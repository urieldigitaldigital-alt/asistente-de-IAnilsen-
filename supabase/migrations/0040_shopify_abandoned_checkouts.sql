-- Integración con Shopify para detectar carritos/pagos abandonados y que
-- Sofía le escriba al cliente por WhatsApp para intentar recuperar la venta.
create table public.shopify_credentials (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  shop_domain text not null,
  access_token_encrypted text not null,
  updated_at timestamptz not null default now()
);

alter table public.shopify_credentials enable row level security;

create policy shopify_credentials_select on public.shopify_credentials
  for select to authenticated
  using (clinic_id = public.current_clinic_id());

create policy shopify_credentials_upsert on public.shopify_credentials
  for insert to authenticated
  with check (clinic_id = public.current_clinic_id());

create policy shopify_credentials_update on public.shopify_credentials
  for update to authenticated
  using (clinic_id = public.current_clinic_id());

-- Un registro por checkout abandonado de Shopify, para no mandarle el mensaje
-- de recuperación dos veces al mismo cliente por el mismo carrito.
create table public.abandoned_checkouts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  shopify_checkout_id bigint not null,
  customer_name text,
  customer_phone text,
  customer_email text,
  total_price numeric,
  currency text,
  checkout_url text,
  abandoned_at timestamptz not null,
  whatsapp_sent_at timestamptz,
  recovered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (clinic_id, shopify_checkout_id)
);

alter table public.abandoned_checkouts enable row level security;

create policy abandoned_checkouts_select on public.abandoned_checkouts
  for select to authenticated
  using (clinic_id = public.current_clinic_id());

-- Cron de recuperación de carritos (correr a mano en el SQL Editor de
-- Supabase, igual que los de 0032 y 0036 — requiere pg_cron y pg_net ya
-- habilitados):
--
-- select cron.schedule(
--   'shopify-sync-abandoned-checkouts',
--   '*/15 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://TU_DOMINIO/api/shopify/sync-abandoned',
--     headers := jsonb_build_object('x-cron-secret', 'EL_MISMO_VALOR_DE_WHATSAPP_CRON_SECRET', 'Content-Type', 'application/json'),
--     body := '{}'::jsonb
--   );
--   $$
-- );
