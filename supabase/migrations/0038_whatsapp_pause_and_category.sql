-- Pausar el bot en una conversación puntual (para que conteste el dueño a
-- mano) y categoría de la conversación (para poder filtrar el inbox por
-- tipo: pago rechazado, compra mayorista, retraso de pedido, etc.).
alter table public.whatsapp_sessions add column if not exists bot_paused boolean not null default false;
alter table public.whatsapp_sessions add column if not exists category text;
