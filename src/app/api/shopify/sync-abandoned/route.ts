import { NextResponse, type NextRequest } from "next/server";

import { constantTimeEqual } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWhatsappCredentialsByPhoneNumberId } from "@/lib/whatsapp/credentials";
import { sendWhatsAppTemplateMessage } from "@/lib/whatsapp/meta";

// No le escribimos a un carrito recién actualizado (el cliente puede seguir
// completando la compra) — esperamos este tiempo sin novedades del webhook
// de Shopify antes de considerarlo abandonado.
const MIN_ABANDONED_AGE_MINUTES = 60;

const TEMPLATE_NAME = process.env.WHATSAPP_CART_RECOVERY_TEMPLATE_NAME ?? "";
const TEMPLATE_LANG = process.env.WHATSAPP_CART_RECOVERY_TEMPLATE_LANG ?? "es";

/** Shopify guarda el teléfono como lo escribió el cliente — solo mandamos el mensaje si ya viene en formato internacional E.164, para no adivinar el código de país. */
function toE164OrNull(phone: string | null): string | null {
  if (!phone) return null;
  const trimmed = phone.replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(trimmed) ? trimmed : null;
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

    try {
      await sendWhatsAppTemplateMessage({
        phoneNumberId: ownCredentials.metaPhoneNumberId,
        accessToken: ownCredentials.metaAccessToken,
        to: phone,
        templateName: TEMPLATE_NAME,
        languageCode: TEMPLATE_LANG,
        bodyParams: [checkout.customer_name?.trim() || "hola"],
      });
      await admin.from("abandoned_checkouts").update({ whatsapp_sent_at: new Date().toISOString() }).eq("id", checkout.id);
      messaged += 1;
    } catch (err) {
      console.error(`Error mandando el mensaje de recuperación de carrito ${checkout.id}:`, err);
    }
  }

  return NextResponse.json({ messaged });
}
