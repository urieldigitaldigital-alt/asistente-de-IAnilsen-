-- Resumen de productos del carrito abandonado (ej. "2x Café Molido 250g"),
-- para que Sofía pueda mencionarlo al retomar la conversación con el
-- cliente (ver lib/assistant/personalization.ts findPendingCartRecovery).
alter table public.abandoned_checkouts add column if not exists line_items_summary text;
