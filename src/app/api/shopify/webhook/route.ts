import { createHmac, timingSafeEqual } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { getClinicIdByShopDomain } from "@/lib/shopify/credentials";

interface ShopifyCheckoutPayload {
  id: number;
  created_at: string;
  completed_at: string | null;
  total_price: string | null;
  currency: string | null;
  abandoned_checkout_url: string | null;
  phone: string | null;
  email: string | null;
  billing_address?: { phone?: string | null; name?: string | null } | null;
  shipping_address?: { phone?: string | null; name?: string | null } | null;
  customer?: { first_name?: string | null; last_name?: string | null; phone?: string | null } | null;
}

/** HMAC de Shopify: SHA-256 del body crudo con el client secret de la app, en base64 — ver X-Shopify-Hmac-Sha256. */
function verifyShopifyHmac(rawBody: string, hmacHeader: string | null): boolean {
  const secret = process.env.SHOPIFY_APP_CLIENT_SECRET;
  if (!secret || !hmacHeader) return false;
  const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  const digestBuffer = Buffer.from(digest);
  const headerBuffer = Buffer.from(hmacHeader);
  if (digestBuffer.length !== headerBuffer.length) return false;
  return timingSafeEqual(digestBuffer, headerBuffer);
}

/**
 * Shopify avisa acá cuando se crea o actualiza un checkout (ver suscripciones
 * en shopify.app.toml) — reemplaza el polling con un token de la Admin API,
 * que Shopify dejó de aceptar como no-expirable para apps nuevas. No hace
 * falta ningún token: el payload del webhook ya trae todo lo que
 * necesitamos, y el envío del WhatsApp de recuperación lo dispara
 * api/shopify/sync-abandoned por cron, mirando esta tabla.
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const hmacHeader = request.headers.get("x-shopify-hmac-sha256");
  if (!verifyShopifyHmac(rawBody, hmacHeader)) {
    return NextResponse.json({ error: "invalid_hmac" }, { status: 401 });
  }

  const shopDomain = request.headers.get("x-shopify-shop-domain");
  if (!shopDomain) {
    return NextResponse.json({ error: "missing_shop_domain" }, { status: 400 });
  }

  const payload = JSON.parse(rawBody) as ShopifyCheckoutPayload;

  const admin = createAdminClient();
  const clinicId = await getClinicIdByShopDomain(shopDomain, admin);
  if (!clinicId) {
    // Ninguna clínica reclamó este dominio todavía — nada que hacer.
    return NextResponse.json({});
  }

  const phone =
    payload.phone || payload.customer?.phone || payload.shipping_address?.phone || payload.billing_address?.phone || null;
  const name =
    payload.customer && (payload.customer.first_name || payload.customer.last_name)
      ? [payload.customer.first_name, payload.customer.last_name].filter(Boolean).join(" ")
      : payload.shipping_address?.name || payload.billing_address?.name || null;

  const { error } = await admin.from("abandoned_checkouts").upsert(
    {
      clinic_id: clinicId,
      shopify_checkout_id: payload.id,
      customer_name: name,
      customer_phone: phone,
      customer_email: payload.email ?? null,
      total_price: payload.total_price ? Number(payload.total_price) : null,
      currency: payload.currency,
      checkout_url: payload.abandoned_checkout_url,
      abandoned_at: payload.created_at,
      completed_at: payload.completed_at,
      recovered_at: payload.completed_at,
    },
    { onConflict: "clinic_id,shopify_checkout_id" }
  );
  if (error) {
    console.error("Error guardando el checkout de Shopify del webhook:", error);
    return NextResponse.json({ error: "db_error" }, { status: 500 });
  }

  return NextResponse.json({});
}
