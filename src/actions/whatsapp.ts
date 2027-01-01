"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import type { LeadInterestLevel, WhatsappConversationStatus } from "@/types/database";
import { getOwnWhatsappCredentials, saveWhatsappCredentials } from "@/lib/whatsapp/credentials";
import { logWhatsappMessage, updateConversationInterest, updateConversationStatus } from "@/lib/whatsapp/messages";
import { checkWhatsAppConnection, sendWhatsAppMessage, sendWhatsAppTemplateMessage } from "@/lib/whatsapp/meta";
import { startWhatsappConversationSchema, whatsappCredentialsFormSchema, whatsappReplySchema } from "@/lib/validation";

export interface WhatsappActionState {
  error: string | null;
  success: string | null;
}

/**
 * Prueba de verdad la conexión de WhatsApp contra Meta y devuelve el
 * resultado en lenguaje de dueño de negocio — es lo que respalda el botón
 * "Probar ahora". No manda ningún mensaje: solo confirma que el número sigue
 * conectado y que el permiso no se venció.
 */
export async function testWhatsappConnectionAction(): Promise<WhatsappActionState> {
  const supabase = await createClient();

  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) return { error: "No se encontró el negocio del usuario.", success: null };

  const credentials = await getOwnWhatsappCredentials(clinic.id, supabase);
  if (!credentials) return { error: "Todavía no conectaste WhatsApp.", success: null };

  const result = await checkWhatsAppConnection(credentials.metaPhoneNumberId, credentials.metaAccessToken);
  if (!result.ok) {
    return { error: result.reason, success: null };
  }

  return {
    error: null,
    success: `Todo en orden: tu WhatsApp ${result.whatsappNumber} está conectado y el asistente puede responder.`,
  };
}

export async function saveWhatsappCredentialsAction(
  _prevState: WhatsappActionState,
  formData: FormData
): Promise<WhatsappActionState> {
  const parsed = whatsappCredentialsFormSchema.safeParse({
    whatsappNumber: formData.get("whatsappNumber"),
    metaPhoneNumberId: formData.get("metaPhoneNumberId"),
    metaAccessToken: formData.get("metaAccessToken"),
    metaVerifyToken: formData.get("metaVerifyToken"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos.", success: null };
  }

  try {
    await saveWhatsappCredentials(parsed.data);
    revalidatePath("/integraciones");
    return { error: null, success: "WhatsApp conectado." };
  } catch (err) {
    console.error("Error guardando las credenciales de WhatsApp:", err);
    // Los errores de Supabase/Postgrest son objetos planos (no instancias de
    // Error), así que `err instanceof Error` no los detecta y se perdía el
    // motivo real — acá se cubren ambos casos.
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "No se pudo conectar WhatsApp.";
    return { error: message, success: null };
  }
}

export async function updateWhatsappStatusAction(sessionId: string, status: WhatsappConversationStatus): Promise<void> {
  const supabase = await createClient();
  await updateConversationStatus(supabase, sessionId, status);
  revalidatePath("/whatsapp");
}

export async function updateWhatsappInterestAction(sessionId: string, interestLevel: LeadInterestLevel): Promise<void> {
  const supabase = await createClient();
  await updateConversationInterest(supabase, sessionId, interestLevel);
  revalidatePath("/whatsapp");
}

/**
 * Pausa o reanuda al asistente en una conversación puntual, para que el
 * dueño pueda contestar a mano sin que el bot se meta — ver también
 * api/whatsapp/webhook, que no programa pending_reply_at mientras está
 * pausada. Al pausar, cancela cualquier respuesta automática ya programada.
 * Al reanudar, si el último mensaje es del cliente y quedó sin contestar,
 * programa la respuesta para que el bot retome.
 */
export async function toggleWhatsappBotPausedAction(sessionId: string, paused: boolean): Promise<void> {
  const supabase = await createClient();

  if (paused) {
    await supabase.from("whatsapp_sessions").update({ bot_paused: true, pending_reply_at: null }).eq("id", sessionId);
    revalidatePath("/whatsapp");
    return;
  }

  const { data: lastMessage } = await supabase
    .from("whatsapp_messages")
    .select("role")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  await supabase
    .from("whatsapp_sessions")
    .update({
      bot_paused: false,
      pending_reply_at: lastMessage?.role === "customer" ? new Date().toISOString() : null,
    })
    .eq("id", sessionId);
  revalidatePath("/whatsapp");
}

export interface SendWhatsappReplyState {
  error: string | null;
}

/** Contesta manualmente desde el panel una conversación de WhatsApp (además de las respuestas automáticas del asistente). */
export async function sendWhatsappReplyAction(sessionId: string, body: string): Promise<SendWhatsappReplyState> {
  const parsed = whatsappReplySchema.safeParse({ body });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Mensaje inválido." };
  }

  const supabase = await createClient();

  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) return { error: "No se encontró el negocio del usuario." };

  const { data: session, error: sessionError } = await supabase
    .from("whatsapp_sessions")
    .select("id, customer_phone")
    .eq("id", sessionId)
    .single();
  if (sessionError || !session) return { error: "No se encontró la conversación." };

  const credentials = await getOwnWhatsappCredentials(clinic.id, supabase);
  if (!credentials) return { error: "Conectá WhatsApp en Integraciones antes de contestar desde acá." };

  try {
    await sendWhatsAppMessage({
      phoneNumberId: credentials.metaPhoneNumberId,
      accessToken: credentials.metaAccessToken,
      to: session.customer_phone,
      body: parsed.data.body,
    });
    await logWhatsappMessage(supabase, { clinicId: clinic.id, sessionId: session.id, role: "business", body: parsed.data.body });
    revalidatePath("/whatsapp");
    return { error: null };
  } catch (err) {
    console.error("Error enviando la respuesta manual de WhatsApp:", err);
    return { error: "No se pudo enviar el mensaje. Revisá que el Access Token de Meta en Integraciones siga vigente." };
  }
}

export interface StartWhatsappConversationState {
  error: string | null;
  sessionId: string | null;
}

/**
 * Inicia desde el panel una conversación nueva de WhatsApp con un número que
 * todavía no le escribió al bot (ej. un lead que se contactó por otro medio).
 * A diferencia de sendWhatsappReplyAction, acá no existe la sesión todavía, y
 * Meta exige una plantilla aprobada para el primer contacto (no deja mandar
 * texto libre a un número sin una ventana de 24hs abierta) — por eso el texto
 * que escribe el dueño viaja como variable de la plantilla configurada en
 * WHATSAPP_FIRST_CONTACT_TEMPLATE_NAME, en vez de mandarse tal cual.
 */
export async function startWhatsappConversationAction(
  customerPhone: string,
  customerName: string,
  body: string
): Promise<StartWhatsappConversationState> {
  const parsed = startWhatsappConversationSchema.safeParse({
    customerPhone,
    customerName: customerName.trim() === "" ? undefined : customerName,
    body,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos.", sessionId: null };
  }

  const templateName = process.env.WHATSAPP_FIRST_CONTACT_TEMPLATE_NAME ?? "";
  const templateLang = process.env.WHATSAPP_FIRST_CONTACT_TEMPLATE_LANG ?? "es";
  if (!templateName) {
    return { error: "Falta configurar la plantilla para iniciar chats nuevos (WHATSAPP_FIRST_CONTACT_TEMPLATE_NAME).", sessionId: null };
  }

  const supabase = await createClient();

  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) return { error: "No se encontró el negocio del usuario.", sessionId: null };

  const credentials = await getOwnWhatsappCredentials(clinic.id, supabase);
  if (!credentials) return { error: "Conectá WhatsApp en Integraciones antes de escribir desde acá.", sessionId: null };

  const { data: session, error: sessionError } = await supabase
    .from("whatsapp_sessions")
    .upsert(
      { clinic_id: clinic.id, customer_phone: parsed.data.customerPhone, customer_name: parsed.data.customerName ?? null },
      { onConflict: "clinic_id,customer_phone" }
    )
    .select("id")
    .single();
  if (sessionError || !session) {
    console.error("Error creando la conversación nueva de WhatsApp:", sessionError);
    return {
      error: "No se pudo crear la conversación. Puede faltar aplicar la migración 0039 en la base de datos.",
      sessionId: null,
    };
  }

  try {
    await sendWhatsAppTemplateMessage({
      phoneNumberId: credentials.metaPhoneNumberId,
      accessToken: credentials.metaAccessToken,
      to: parsed.data.customerPhone,
      templateName,
      languageCode: templateLang,
      namedBodyParams: { mensaje: parsed.data.body },
    });
  } catch (err) {
    console.error("Error enviando el mensaje inicial de WhatsApp:", err);
    return {
      error: "Meta rechazó el mensaje — revisá que la plantilla siga aprobada y que el texto no sea demasiado distinto del aprobado.",
      sessionId: session.id,
    };
  }

  await logWhatsappMessage(supabase, { clinicId: clinic.id, sessionId: session.id, role: "business", body: parsed.data.body });
  revalidatePath("/whatsapp");
  return { error: null, sessionId: session.id };
}
