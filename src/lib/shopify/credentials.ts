import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

/**
 * No guardamos ningún token de Shopify: desde que Shopify dejó de aceptar
 * tokens no expirables para apps nuevas, la única forma sostenible de leer
 * carritos abandonados sin un flujo de refresco de sesión es que Shopify nos
 * avise por webhook (ver api/shopify/webhook) — el dominio acá solo sirve
 * para enrutar esos webhooks a la clínica dueña de la tienda.
 */
export interface ShopifyCredentialsInput {
  shopDomain: string;
}

/** Guarda (o actualiza) el dominio de Shopify del negocio del usuario autenticado. */
export async function saveShopifyCredentials(input: ShopifyCredentialsInput): Promise<void> {
  const supabase = await createClient();
  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) throw new Error("No se encontró el negocio del usuario.");

  const { error } = await supabase
    .from("shopify_credentials")
    .upsert({ clinic_id: clinic.id, shop_domain: input.shopDomain }, { onConflict: "clinic_id" });
  if (error) throw error;
}

export interface ShopifyCredentialsSummary {
  shopDomain: string;
}

/** Datos ya guardados para precargar el formulario de Integraciones. */
export async function getShopifyCredentialsSummary(
  clinicId: string,
  supabase: SupabaseClient<Database>
): Promise<ShopifyCredentialsSummary | null> {
  const { data } = await supabase.from("shopify_credentials").select("shop_domain").eq("clinic_id", clinicId).maybeSingle();
  if (!data) return null;
  return { shopDomain: data.shop_domain };
}

/** Resuelve la clínica dueña de una tienda a partir del dominio que manda Shopify en el webhook (cliente admin, sin sesión de usuario). */
export async function getClinicIdByShopDomain(shopDomain: string, supabase: SupabaseClient<Database>): Promise<string | null> {
  const { data } = await supabase.from("shopify_credentials").select("clinic_id").eq("shop_domain", shopDomain).maybeSingle();
  return data?.clinic_id ?? null;
}
