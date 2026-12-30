const API_VERSION = "2024-10";

export interface ShopifyAbandonedCheckout {
  shopifyCheckoutId: number;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  totalPrice: string | null;
  currency: string | null;
  checkoutUrl: string | null;
  abandonedAt: string;
}

interface ShopifyCheckout {
  id: number;
  created_at: string;
  total_price: string | null;
  currency: string | null;
  abandoned_checkout_url: string | null;
  phone: string | null;
  email: string | null;
  billing_address?: { phone?: string | null; name?: string | null } | null;
  shipping_address?: { phone?: string | null; name?: string | null } | null;
  customer?: { first_name?: string | null; last_name?: string | null; phone?: string | null } | null;
}

function normalizeShopDomain(shopDomain: string): string {
  return shopDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

/** Trae los checkouts que Shopify considera abandonados (creados hace más de `minAgeMinutes` y sin orden completada). */
export async function fetchAbandonedCheckouts(
  shopDomain: string,
  accessToken: string,
  minAgeMinutes: number
): Promise<ShopifyAbandonedCheckout[]> {
  const domain = normalizeShopDomain(shopDomain);
  const createdAtMax = new Date(Date.now() - minAgeMinutes * 60 * 1000).toISOString();
  const url = `https://${domain}/admin/api/${API_VERSION}/checkouts.json?status=open&created_at_max=${encodeURIComponent(createdAtMax)}&limit=250`;

  const response = await fetch(url, { headers: { "X-Shopify-Access-Token": accessToken } });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Shopify rechazó la consulta de checkouts abandonados (${response.status}): ${text.slice(0, 300)}`);
  }

  const data = (await response.json()) as { checkouts?: ShopifyCheckout[] };
  const checkouts = data.checkouts ?? [];

  return checkouts.map((checkout) => {
    const phone = checkout.phone || checkout.customer?.phone || checkout.shipping_address?.phone || checkout.billing_address?.phone || null;
    const name =
      checkout.customer && (checkout.customer.first_name || checkout.customer.last_name)
        ? [checkout.customer.first_name, checkout.customer.last_name].filter(Boolean).join(" ")
        : checkout.shipping_address?.name || checkout.billing_address?.name || null;

    return {
      shopifyCheckoutId: checkout.id,
      customerName: name,
      customerPhone: phone,
      customerEmail: checkout.email ?? null,
      totalPrice: checkout.total_price ?? null,
      currency: checkout.currency ?? null,
      checkoutUrl: checkout.abandoned_checkout_url ?? null,
      abandonedAt: checkout.created_at,
    };
  });
}

/** Confirma que el dominio y el token son válidos consultando los datos básicos de la tienda — respalda el botón "Probar ahora". */
export async function fetchShopInfo(shopDomain: string, accessToken: string): Promise<{ name: string }> {
  const domain = normalizeShopDomain(shopDomain);
  const url = `https://${domain}/admin/api/${API_VERSION}/shop.json`;

  const response = await fetch(url, { headers: { "X-Shopify-Access-Token": accessToken } });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Shopify rechazó la conexión (${response.status}): ${text.slice(0, 300)}`);
  }
  const data = (await response.json()) as { shop?: { name?: string } };
  if (!data.shop?.name) throw new Error("Shopify no devolvió los datos de la tienda.");
  return { name: data.shop.name };
}
