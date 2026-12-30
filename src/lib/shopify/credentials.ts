import type { SupabaseClient } from "@supabase/supabase-js";

import { decrypt, encrypt } from "@/lib/crypto";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

export interface ShopifyCredentialsInput {
  shopDomain: string;
  accessToken: string;
}

export interface DecryptedShopifyCredentials {
  shopDomain: string;
  accessToken: string;
}

/** Guarda (o actualiza) las credenciales de Shopify del negocio del usuario autenticado. */
export async function saveShopifyCredentials(input: ShopifyCredentialsInput): Promise<void> {
  const supabase = await createClient();
  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) throw new Error("No se encontró el negocio del usuario.");

  const { error } = await supabase.from("shopify_credentials").upsert(
    {
      clinic_id: clinic.id,
      shop_domain: input.shopDomain,
      access_token_encrypted: encrypt(input.accessToken),
    },
    { onConflict: "clinic_id" }
  );
  if (error) throw error;
}

export interface ShopifyCredentialsSummary {
  shopDomain: string;
}

/** Datos ya guardados, no secretos, para precargar el formulario de Integraciones (el Access Token nunca se muestra). */
export async function getShopifyCredentialsSummary(
  clinicId: string,
  supabase: SupabaseClient<Database>
): Promise<ShopifyCredentialsSummary | null> {
  const { data } = await supabase.from("shopify_credentials").select("shop_domain").eq("clinic_id", clinicId).maybeSingle();
  if (!data) return null;
  return { shopDomain: data.shop_domain };
}

/** Credenciales descifradas del propio negocio del usuario autenticado (respeta RLS) — uso: probar la conexión desde el panel. */
export async function getOwnShopifyCredentials(
  clinicId: string,
  supabase: SupabaseClient<Database>
): Promise<DecryptedShopifyCredentials | null> {
  const { data, error } = await supabase
    .from("shopify_credentials")
    .select("shop_domain, access_token_encrypted")
    .eq("clinic_id", clinicId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { shopDomain: data.shop_domain, accessToken: decrypt(data.access_token_encrypted) };
}

/** Todas las credenciales de Shopify conectadas — uso: cron de sincronización de carritos abandonados (cliente admin). */
export async function getAllShopifyCredentials(
  supabase: SupabaseClient<Database>
): Promise<Array<DecryptedShopifyCredentials & { clinicId: string }>> {
  const { data, error } = await supabase.from("shopify_credentials").select("clinic_id, shop_domain, access_token_encrypted");
  if (error) throw error;
  return (data ?? []).map((row) => ({
    clinicId: row.clinic_id,
    shopDomain: row.shop_domain,
    accessToken: decrypt(row.access_token_encrypted),
  }));
}
