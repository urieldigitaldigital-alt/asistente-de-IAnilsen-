"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import { saveShopifyCredentials } from "@/lib/shopify/credentials";
import { shopifyCredentialsFormSchema } from "@/lib/validation";

export interface ShopifyActionState {
  error: string | null;
  success: string | null;
}

export async function saveShopifyCredentialsAction(
  _prevState: ShopifyActionState,
  formData: FormData
): Promise<ShopifyActionState> {
  const parsed = shopifyCredentialsFormSchema.safeParse({ shopDomain: formData.get("shopDomain") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos.", success: null };
  }

  const supabase = await createClient();
  const { data: clinic, error: clinicError } = await supabase.from("clinics").select("id").single();
  if (clinicError || !clinic) return { error: "No se encontró el negocio del usuario.", success: null };

  try {
    await saveShopifyCredentials({ shopDomain: parsed.data.shopDomain });
    revalidatePath("/integraciones");
    return { error: null, success: "Shopify conectado." };
  } catch (err) {
    console.error("Error guardando el dominio de Shopify:", err);
    const message =
      err instanceof Error
        ? err.message
        : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "No se pudo conectar Shopify.";
    return { error: message, success: null };
  }
}
