-- Permite al dueño del negocio iniciar desde el panel una conversación de
-- WhatsApp nueva (escribirle primero a un número que nunca le escribió al
-- bot) — hasta ahora solo el webhook (cliente admin) podía crear filas en
-- whatsapp_sessions, porque siempre era el cliente quien escribía primero.
create policy whatsapp_sessions_insert on public.whatsapp_sessions
  for insert to authenticated
  with check (clinic_id = public.current_clinic_id());
