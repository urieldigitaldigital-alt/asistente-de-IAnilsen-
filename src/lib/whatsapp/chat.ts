import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";

import { buildPersonalizedFirstMessage, findPendingCartRecovery, findReturningCustomerOrderDetails } from "@/lib/assistant/personalization";
import { buildSystemPrompt } from "@/lib/assistant/promptBuilder";
import { buildAssistantTools } from "@/lib/assistant/tools";
import { dispatchToolCall, type ToolHandlerContext } from "@/lib/assistant/toolHandlers";
import { TOOL_NAMES } from "@/lib/assistant/tools";
import { acknowledgeWithReactionSchema } from "@/lib/validation";
import { logWhatsappMessage } from "@/lib/whatsapp/messages";
import { sendWhatsAppMessage, sendWhatsAppReaction } from "@/lib/whatsapp/meta";
import type { AgentConfig, BusinessType, Clinic, Database } from "@/types/database";

// Haiku 4.5 confirmaba citas/pedidos por texto ("listo, quedó agendado") sin
// haber llamado nunca al tool correspondiente — el cliente se iba creyendo
// que quedó todo listo y nunca se guardaba nada. Sonnet respeta mucho mejor
// la regla de "nunca confirmes sin llamar al tool" (ver promptBuilder.ts).
const MODEL = "claude-sonnet-5";
const MAX_TOOL_TURNS = 6;
// Si pasaron 5+ horas desde el mensaje anterior del cliente, tratamos este
// mensaje como si fuera el inicio de una conversación nueva (saludo fresco,
// se vuelve a ofrecer reusar los datos guardados) en vez de seguir el hilo
// como si no hubiera pasado el tiempo.
const NEW_DAY_GAP_HOURS = 5;

function getAnthropicClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY no está configurada.");
  return new Anthropic({ apiKey });
}

/** Tools del negocio (mismo `dispatchToolCall`, misma lógica) traducidas al formato de Claude. */
function buildClaudeTools(businessType: BusinessType, salesClosingEnabled: boolean): Anthropic.Tool[] {
  return buildAssistantTools({ businessType, salesClosingEnabled }).map((tool) => ({
    name: tool.function.name,
    description: tool.function.description,
    input_schema: tool.function.parameters as Anthropic.Tool.InputSchema,
  }));
}

export interface WhatsappConversation {
  id: string;
  botPaused: boolean;
}

/** Busca (o crea) la conversación de WhatsApp para este negocio + número del cliente. */
export async function getOrCreateWhatsappSession(params: {
  clinicId: string;
  customerPhone: string;
  admin: SupabaseClient<Database>;
}): Promise<WhatsappConversation> {
  const { clinicId, customerPhone, admin } = params;

  // select("*") en vez de nombrar bot_paused a mano: mientras la migración
  // 0038 no esté aplicada en la base, esa columna no existe todavía — pedirla
  // por nombre rompería la consulta entera (y con ella, cada mensaje de
  // WhatsApp). Así, sin la columna, simplemente no viene en el resultado y
  // seguimos andando como si nunca se hubiera pausado nada.
  const { data: existing } = await admin
    .from("whatsapp_sessions")
    .select("*")
    .eq("clinic_id", clinicId)
    .eq("customer_phone", customerPhone)
    .maybeSingle();
  if (existing) return { id: existing.id, botPaused: existing.bot_paused ?? false };

  const { data: created, error } = await admin
    .from("whatsapp_sessions")
    .upsert({ clinic_id: clinicId, customer_phone: customerPhone }, { onConflict: "clinic_id,customer_phone" })
    .select("*")
    .single();
  if (error || !created) throw error ?? new Error("No se pudo crear la conversación de WhatsApp.");

  return { id: created.id, botPaused: created.bot_paused ?? false };
}

/**
 * Manda el mensaje entrante del cliente a Claude (con el mismo prompt y las
 * mismas herramientas que usan las llamadas, más el historial de la
 * conversación) y devuelve la respuesta final en texto, ejecutando las
 * tools que haga falta en el camino.
 */
export interface ChatReplyResult {
  text: string | null;
  /** Si está presente, hay que reaccionar al último mensaje del cliente con este emoji en vez de mandar texto. */
  reaction: string | null;
}

export async function sendChatMessage(params: {
  admin: SupabaseClient<Database>;
  clinic: Clinic;
  config: AgentConfig;
  sessionId: string;
  customerPhone: string;
  input: string;
}): Promise<ChatReplyResult> {
  const { admin, clinic, config, sessionId, customerPhone, input } = params;
  const anthropic = getAnthropicClient();

  // DESC + limit trae los 30 más RECIENTES (no los 30 más viejos); se
  // revierte después para mandarlos en orden cronológico como espera Claude.
  const { data: recentDesc } = await admin
    .from("whatsapp_messages")
    .select("role, body, created_at")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false })
    .limit(30);
  const history = (recentDesc ?? []).slice().reverse();

  // El mensaje actual del cliente ya se guardó en whatsapp_messages antes de
  // llamar a esta función (ver api/whatsapp/webhook/route.ts), así que ya es
  // el último elemento de `history` — evita mandarlo duplicado a Claude.
  const lastEntry = history[history.length - 1];
  const currentAlreadyInHistory = lastEntry?.role === "customer" && lastEntry.body === input;
  const priorHistory = currentAlreadyInHistory ? history.slice(0, -1) : history;

  const messages: Anthropic.MessageParam[] = priorHistory.map((m) => ({
    role: m.role === "customer" ? "user" : "assistant",
    content: m.body,
  }));
  messages.push({ role: "user", content: input });

  const tools = buildClaudeTools(clinic.business_type, config.sales_closing_enabled);
  const lastPriorMessageAt = priorHistory[priorHistory.length - 1]?.created_at;
  const hoursSinceLastMessage = lastPriorMessageAt ? (Date.now() - new Date(lastPriorMessageAt).getTime()) / 3_600_000 : Infinity;
  // Conversación nueva o retomada después de un rato largo: usa el saludo de
  // bienvenida/personalizado a cliente recurrente configurado en
  // Personalización, y recién ahí vuelve a ofrecer reusar los datos
  // guardados de un pedido anterior.
  const isNewDay = priorHistory.length === 0 || hoursSinceLastMessage >= NEW_DAY_GAP_HOURS;
  const greeting = isNewDay ? await buildPersonalizedFirstMessage(admin, clinic, config, customerPhone) : null;
  const returningCustomer = isNewDay ? await findReturningCustomerOrderDetails(admin, clinic, customerPhone) : null;
  const cartRecovery = await findPendingCartRecovery(admin, clinic.id, customerPhone);
  const system = buildSystemPrompt(clinic, config, {
    opening: greeting ? { greeting } : undefined,
    returningCustomer,
    cartRecovery,
  });
  const ctx: ToolHandlerContext = { admin, clinic, config, whatsappSessionId: sessionId };

  for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system,
      tools,
      messages,
    });

    if (response.stop_reason !== "tool_use") {
      const textBlock = response.content.find((block) => block.type === "text");
      return { text: textBlock && textBlock.type === "text" ? textBlock.text : null, reaction: null };
    }

    // Caso especial: reaccionar en vez de responder con texto. Se corta el
    // loop acá mismo — no tiene sentido seguir pidiéndole más turnos al
    // modelo si ya decidió que no hace falta decir nada.
    const reactionBlock = response.content.find(
      (block) => block.type === "tool_use" && block.name === TOOL_NAMES.acknowledgeWithReaction
    );
    if (reactionBlock && reactionBlock.type === "tool_use") {
      const parsed = acknowledgeWithReactionSchema.safeParse(reactionBlock.input);
      return { text: null, reaction: parsed.success ? parsed.data.emoji : "❤️" };
    }

    messages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type === "tool_use") {
        const result = await dispatchToolCall(ctx, block.name, block.input);
        toolResults.push({ type: "tool_result", tool_use_id: block.id, content: result });
      }
    }
    messages.push({ role: "user", content: toolResults });
  }

  return { text: null, reaction: null };
}

/**
 * Genera y manda la respuesta real de una conversación cuya "hora de
 * contestar" (`pending_reply_at`) ya se cumplió — llamada por el cron de
 * `api/whatsapp/process-pending`, nunca directo desde el webhook (ver ese
 * archivo para el porqué del delay). Si el último mensaje de la conversación
 * no es del cliente (p. ej. el dueño ya contestó a mano mientras esperaba),
 * no hace nada — no hay nada nuevo que responder.
 */
export async function replyToPendingWhatsappSession(params: {
  admin: SupabaseClient<Database>;
  clinic: Clinic;
  config: AgentConfig;
  sessionId: string;
  customerPhone: string;
  credentials: { metaPhoneNumberId: string; metaAccessToken: string };
}): Promise<void> {
  const { admin, clinic, config, sessionId, customerPhone, credentials } = params;

  // El dueño puede pausar el bot en una conversación puntual para contestar
  // a mano — mientras está pausada, nunca llega acá (ver api/whatsapp/webhook,
  // que no programa pending_reply_at si está pausada), pero por las dudas de
  // una carrera (justo la pausó mientras ya estaba programada) lo chequeamos de nuevo.
  const { data: session } = await admin.from("whatsapp_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (session?.bot_paused) return;

  const { data: lastMessage } = await admin
    .from("whatsapp_messages")
    .select("role, body, wa_message_id")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!lastMessage || lastMessage.role !== "customer") return;

  const reply = await sendChatMessage({
    admin,
    clinic,
    config,
    sessionId,
    customerPhone,
    input: lastMessage.body,
  });

  if (reply.reaction) {
    if (lastMessage.wa_message_id) {
      await sendWhatsAppReaction({
        phoneNumberId: credentials.metaPhoneNumberId,
        accessToken: credentials.metaAccessToken,
        to: customerPhone,
        messageId: lastMessage.wa_message_id,
        emoji: reply.reaction,
      });
      await logWhatsappMessage(admin, {
        clinicId: clinic.id,
        sessionId,
        role: "assistant",
        body: `(reaccionó con ${reply.reaction})`,
      });
    }
    return;
  }

  const replyText = reply.text ?? "Gracias por tu mensaje. En breve te contestamos.";

  await logWhatsappMessage(admin, {
    clinicId: clinic.id,
    sessionId,
    role: "assistant",
    body: replyText,
  });

  await sendWhatsAppMessage({
    phoneNumberId: credentials.metaPhoneNumberId,
    accessToken: credentials.metaAccessToken,
    to: customerPhone,
    body: replyText,
  });
}
