import { NextResponse, type NextRequest } from "next/server";

import { constantTimeEqual } from "@/lib/crypto";
import { fetchAbandonedCheckouts } from "@/lib/shopify/client";
import { getAllShopifyCredentials } from "@/lib/shopify/credentials";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWhatsappCredentialsByPhoneNumberId } from "@/lib/whatsapp/credentials";
import { sendWhatsAppTemplateMessage } from "@/lib/whatsapp/meta";

// No le escribimos a un carrito recién creado (el cliente puede seguir
// completando la compra) — esperamos este tiempo de inactividad antes de
// considerarlo abandonado, igual que lo hace el propio panel de Shopify.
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
 * 0040). Por cada negocio con Shopify conectado: trae los checkouts
 * abandonados, los guarda (idempotente por shopify_checkout_id) y le manda
 * al cliente un mensaje de plantilla de WhatsApp para intentar recuperar la
 * venta — solo una vez por carrito.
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
  const shopifyCredentials = await getAllShopifyCredentials(admin);

  let synced = 0;
  let messaged = 0;

  for (const credentials of shopifyCredentials) {
    let checkouts;
    try {
      checkouts = await fetchAbandonedCheckouts(credentials.shopDomain, credentials.accessToken, MIN_ABANDONED_AGE_MINUTES);
    } catch (err) {
      console.error(`Error trayendo checkouts abandonados de Shopify para la clínica ${credentials.clinicId}:`, err);
      continue;
    }

    const whatsapp = await admin
      .from("whatsapp_credentials")
      .select("meta_phone_number_id")
      .eq("clinic_id", credentials.clinicId)
      .maybeSingle();

    for (const checkout of checkouts) {
      const { data: row, error } = await admin
        .from("abandoned_checkouts")
        .upsert(
          {
            clinic_id: credentials.clinicId,
            shopify_checkout_id: checkout.shopifyCheckoutId,
            customer_name: checkout.customerName,
            customer_phone: checkout.customerPhone,
            customer_email: checkout.customerEmail,
            total_price: checkout.totalPrice ? Number(checkout.totalPrice) : null,
            currency: checkout.currency,
            checkout_url: checkout.checkoutUrl,
            abandoned_at: checkout.abandonedAt,
          },
          { onConflict: "clinic_id,shopify_checkout_id", ignoreDuplicates: false }
        )
        .select("id, whatsapp_sent_at, customer_phone, customer_name")
        .single();

      if (error || !row) {
        console.error("Error guardando un checkout abandonado:", error);
        continue;
      }
      synced += 1;

      if (row.whatsapp_sent_at || !whatsapp.data?.meta_phone_number_id) continue;
      const phone = toE164OrNull(row.customer_phone);
      if (!phone) continue;

      const ownCredentials = await getWhatsappCredentialsByPhoneNumberId(whatsapp.data.meta_phone_number_id, admin);
      if (!ownCredentials) continue;

      try {
        await sendWhatsAppTemplateMessage({
          phoneNumberId: ownCredentials.metaPhoneNumberId,
          accessToken: ownCredentials.metaAccessToken,
          to: phone,
          templateName: TEMPLATE_NAME,
          languageCode: TEMPLATE_LANG,
          bodyParams: [row.customer_name?.trim() || "hola"],
        });
        await admin.from("abandoned_checkouts").update({ whatsapp_sent_at: new Date().toISOString() }).eq("id", row.id);
        messaged += 1;
      } catch (err) {
        console.error(`Error mandando el mensaje de recuperación de carrito al checkout ${checkout.shopifyCheckoutId}:`, err);
      }
    }
  }

  return NextResponse.json({ synced, messaged });
}
