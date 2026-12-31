"use client";

import { CheckCircleIcon, StorefrontIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useActionState } from "react";

import { saveShopifyCredentialsAction, type ShopifyActionState } from "@/actions/shopify";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label } from "@/components/ui/Input";

const idleState: ShopifyActionState = { error: null, success: null };

export function ShopifyCard({
  connected,
  initialValues,
}: {
  connected: boolean;
  initialValues: { shopDomain: string } | null;
}) {
  const [state, formAction, pending] = useActionState(saveShopifyCredentialsAction, idleState);

  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <StorefrontIcon size={20} weight="fill" className="text-primary" />
        <h2 className="text-sm font-semibold">Shopify</h2>
      </div>

      <p className="flex items-center gap-1.5 text-sm">
        {connected ? (
          <>
            <CheckCircleIcon size={16} weight="fill" className="text-emerald-600 dark:text-emerald-400" />
            Conectado{initialValues ? `: ${initialValues.shopDomain}` : ""}
          </>
        ) : (
          <>
            <WarningCircleIcon size={16} weight="fill" className="text-amber-600 dark:text-amber-400" />
            No conectado
          </>
        )}
      </p>

      <p className="text-sm text-muted">
        Detecta carritos y pagos abandonados de tu tienda, y Sofía le escribe al cliente por WhatsApp para intentar
        recuperar la venta.
      </p>

      <details className="text-sm" open={!connected}>
        <summary className="cursor-pointer text-muted">{connected ? "Dominio de la tienda (avanzado)" : "Conectar Shopify"}</summary>
        <form action={formAction} className="mt-3 space-y-2">
          <div>
            <Label htmlFor="shopDomain">Dominio de tu tienda</Label>
            <Input
              id="shopDomain"
              name="shopDomain"
              placeholder="mi-tienda.myshopify.com"
              defaultValue={initialValues?.shopDomain}
              required
            />
            <p className="mt-1 text-xs text-muted">
              Además de poner el dominio acá, instalá la app &quot;Asistente Nilsen IA&quot; en tu tienda (te la damos
              nosotros) para que Shopify nos avise de los carritos abandonados.
            </p>
          </div>
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Guardando…" : connected ? "Actualizar" : "Conectar Shopify"}
          </Button>
          {state.error && <p className="text-sm text-danger">{state.error}</p>}
          {state.success && <p className="text-sm text-primary">{state.success}</p>}
        </form>
      </details>
    </Card>
  );
}
