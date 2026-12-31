-- Shopify dejó de aceptar tokens no expirables para apps nuevas, así que la
-- recuperación de carritos abandonados pasa a enterarse por webhook (ver
-- api/shopify/webhook y shopify.app.toml) en vez de pedirle datos a la
-- Admin API con un token guardado — ya no hace falta ni se guarda ninguno.
alter table public.shopify_credentials alter column access_token_encrypted drop not null;
alter table public.shopify_credentials add constraint shopify_credentials_shop_domain_key unique (shop_domain);

-- Para saber cuándo un checkout dejó de estar abandonado (se completó la
-- compra) a partir del propio payload del webhook, sin golpear la Admin API.
alter table public.abandoned_checkouts add column if not exists completed_at timestamptz;
