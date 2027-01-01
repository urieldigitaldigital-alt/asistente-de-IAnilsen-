import { NextResponse, type NextRequest } from "next/server";

import { constantTimeEqual } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWhatsappCredentialsByPhoneNumberId } from "@/lib/whatsapp/credentials";
import { logWhatsappMessage } from "@/lib/whatsapp/messages";
import { sendWhatsAppTemplateMessage } from "@/lib/whatsapp/meta";

// No le escribimos a un carrito recién actualizado (el cliente puede seguir
// completando la compra) — esperamos este tiempo sin novedades del webhook
// de Shopify antes de considerarlo abandonado.
const MIN_ABANDONED_AGE_MINUTES = 60;

const TEMPLATE_NAME = process.env.WHATSAPP_CART_RECOVERY_TEMPLATE_NAME ?? "";
const TEMPLATE_LANG = process.env.WHATSAPP_CART_RECOVERY_TEMPLATE_LANG ?? "es";

/** El teléfono ya se normaliza a formato internacional al guardarlo (ver api/shopify/webhook) — esto solo valida que no haya quedado corrupto. */
function toE164OrNull(phone: string | null): string | null {
  if (!phone) return null;
  return /^\+[1-9]\d{6,14}$/.test(phone) ? phone : null;
}

/**
 * Disparado por un cron (pg_cron + pg_net, cada 15 minutos — ver migración
 * 0040). Los checkouts abandonados ya los trae y guarda api/shopify/webhook
 * en tiempo real; acá solo buscamos los que llevan quietos
 * MIN_ABANDONED_AGE_MINUTES sin recuperarse y les mandamos el mensaje de
 * WhatsApp, una sola vez por carrito.
 */
export async function POST(request: NextRequest) {
  const secret = request.headers.get("x-cron-secret") ?? "";
  const expected = process.env.WHATSAPP_CRON_SECRET ?? "";
  if (!expected || !constantTimeEqual(secret, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!TEMPLATE_NAME) {
    console.error("Falta WHATSAPP_CART_RECOVERY_TEMPLATE_NAME — no se puede mandar el mensaje de recuperación.");
    return NextResponse.json({ error: "missing_template_config" }, { status: 500 });
  }

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - MIN_ABANDONED_AGE_MINUTES * 60 * 1000).toISOString();

  const { data: pending, error } = await admin
    .from("abandoned_checkouts")
    .select("id, clinic_id, customer_name, customer_phone")
    .is("whatsapp_sent_at", null)
    .is("recovered_at", null)
    .lte("abandoned_at", cutoff);

  if (error) {
    console.error("Error buscando carritos abandonados pendientes:", error);
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  let messaged = 0;

  for (const checkout of pending ?? []) {
    const phone = toE164OrNull(checkout.customer_phone);
    if (!phone) continue;

    const whatsapp = await admin
      .from("whatsapp_credentials")
      .select("meta_phone_number_id")
      .eq("clinic_id", checkout.clinic_id)
      .maybeSingle();
    if (!whatsapp.data?.meta_phone_number_id) continue;

    const ownCredentials = await getWhatsappCredentialsByPhoneNumberId(whatsapp.data.meta_phone_number_id, admin);
    if (!ownCredentials) continue;

    // Creamos (o reusamos) la conversación ANTES de mandar el mensaje, para
    // que quede visible en /whatsapp como cualquier otro chat — si no, el
    // dueño no tiene forma de ver que Sofía le escribió a este cliente hasta
    // que conteste.
    const { data: session, error: sessionError } = await admin
      .from("whatsapp_sessions")
      .upsert(
        { clinic_id: checkout.clinic_id, customer_phone: phone, customer_name: checkout.customer_name ?? null },
        { onConflict: "clinic_id,customer_phone" }
      )
      .select("id")
      .single();
    if (sessionError || !session) {
      console.error(`Error creando la conversación del carrito abandonado ${checkout.id}:`, sessionError);
      continue;
    }

    try {
      await sendWhatsAppTemplateMessage({
        phoneNumberId: ownCredentials.metaPhoneNumberId,
        accessToken: ownCredentials.metaAccessToken,
        to: phone,
        templateName: TEMPLATE_NAME,
        languageCode: TEMPLATE_LANG,
        // La plantilla aprobada en Meta todavía tiene la variable {{1}} del nombre — ver nota en el mensaje de arriba.
        bodyParams: [checkout.customer_name?.trim() || "hola"],
      });
      await logWhatsappMessage(admin, {
        clinicId: checkout.clinic_id,
        sessionId: session.id,
        role: "business",
        body: "(plantilla) ¿Tuviste algún problema con el pago o te quedó alguna duda?",
      });
      await admin.from("abandoned_checkouts").update({ whatsapp_sent_at: new Date().toISOString() }).eq("id", checkout.id);
      messaged += 1;
    } catch (err) {
      console.error(`Error mandando el mensaje de recuperación de carrito ${checkout.id}:`, err);
    }
  }

  return NextResponse.json({ messaged });
}
