-- Demora antes de contestar por WhatsApp, configurable por negocio — antes
-- era un valor fijo (5 minutos) igual para todos los negocios de la
-- plataforma. null = usar el default de la app (5 minutos).
alter table public.agent_configs add column if not exists reply_delay_minutes smallint;
