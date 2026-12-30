"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import { fetchShopInfo } from "@/lib/shopify/client";
import { getOwnShopifyCredentials, saveShopifyCredentials } from "@/lib/shopify/credentials";
import { shopifyCredentialsFormSchema } from "@/lib/validation";

export interface ShopifyActionState {
  error: string | null;
  success: string | null;
}

export async function saveShopifyCredentialsAction(
  _prevState: ShopifyActionState,
  formData: FormData
): Promise<ShopifyActionState> {
  const parsed = shopifyCredentialsFormSchema.safeParse({
    shopDomain: formData.get("shopDomain"),
    accessToken: formData.get("accessToken"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos.", success: null };
  }

  const supabase = await createClient();
  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) return { error: "No se encontró el negocio del usuario.", success: null };

  let accessToken = parsed.data.accessToken;
  if (!accessToken) {
    const existing = await getOwnShopifyCredentials(clinic.id, supabase);
    if (!existing) return { error: "Falta el Access Token de Shopify.", success: null };
    accessToken = existing.accessToken;
  }

  try {
    await fetchShopInfo(parsed.data.shopDomain, accessToken);
  } catch (err) {
    console.error("Error verificando la conexión de Shopify:", err);
    return { error: "Shopify rechazó esos datos. Revisá el dominio y el Access Token.", success: null };
  }

  try {
    await saveShopifyCredentials({ shopDomain: parsed.data.shopDomain, accessToken });
    revalidatePath("/integraciones");
    return { error: null, success: "Shopify conectado." };
  } catch (err) {
    console.error("Error guardando las credenciales de Shopify:", err);
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "No se pudo conectar Shopify.";
    return { error: message, success: null };
  }
}

export async function testShopifyConnectionAction(): Promise<ShopifyActionState> {
  const supabase = await createClient();
  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) return { error: "No se encontró el negocio del usuario.", success: null };

  const credentials = await getOwnShopifyCredentials(clinic.id, supabase);
  if (!credentials) return { error: "Todavía no conectaste Shopify.", success: null };

  try {
    const shop = await fetchShopInfo(credentials.shopDomain, credentials.accessToken);
    return { error: null, success: `Todo en orden: conectado a la tienda "${shop.name}".` };
  } catch (err) {
    console.error("Error probando la conexión de Shopify:", err);
    return { error: "Shopify rechazó la conexión. El Access Token puede haber vencido — reconectá desde Integraciones.", success: null };
  }
}
