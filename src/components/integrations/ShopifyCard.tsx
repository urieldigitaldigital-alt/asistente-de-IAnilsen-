"use client";

import { CheckCircleIcon, StorefrontIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useActionState, useState, useTransition } from "react";

import { saveShopifyCredentialsAction, testShopifyConnectionAction, type ShopifyActionState } from "@/actions/shopify";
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
  const [testResult, setTestResult] = useState<ShopifyActionState>(idleState);
  const [testing, startTest] = useTransition();

  function handleTest() {
    setTestResult(idleState);
    startTest(async () => {
      setTestResult(await testShopifyConnectionAction());
    });
  }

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

      {connected && (
        <div className="space-y-2">
          <Button type="button" variant="secondary" onClick={handleTest} disabled={testing}>
            {testing ? "Probando…" : "Probar ahora"}
          </Button>
          {testResult.success && (
            <p className="flex items-start gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
              <CheckCircleIcon size={16} weight="fill" className="mt-0.5 shrink-0" />
              {testResult.success}
            </p>
          )}
          {testResult.error && (
            <p className="flex items-start gap-1.5 text-sm text-danger">
              <WarningCircleIcon size={16} weight="fill" className="mt-0.5 shrink-0" />
              {testResult.error}
            </p>
          )}
        </div>
      )}

      <details className="text-sm" open={!connected}>
        <summary className="cursor-pointer text-muted">{connected ? "Datos de la conexión (avanzado)" : "Conectar Shopify"}</summary>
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
          </div>
          <div>
            <Label htmlFor="accessToken">
              Access Token (de tu app personalizada de Shopify){connected ? " — dejalo en blanco si no cambió" : ""}
            </Label>
            <Input id="accessToken" name="accessToken" type="password" autoComplete="off" required={!connected} />
            <p className="mt-1 text-xs text-muted">
              Se genera en tu tienda, en Configuración → Apps y canales de venta → Desarrollar apps. Necesita el permiso
              &quot;read_checkouts&quot;.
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
