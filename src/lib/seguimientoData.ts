import type { SupabaseClient } from "@supabase/supabase-js";

import type { BusinessType, Database } from "@/types/database";

export interface WaitingLead {
  sessionId: string;
  name: string;
  phone: string;
  lastMessageAt: string;
  daysSilent: number;
  interestLevel: Database["public"]["Tables"]["whatsapp_sessions"]["Row"]["interest_level"];
}

export interface FollowUpLead {
  sessionId: string;
  name: string;
  phone: string;
  followedUpAt: string;
  recovered: boolean;
}

export interface UpcomingBooking {
  id: string;
  name: string;
  phone: string;
  when: string;
  label: string;
}

export interface SeguimientoData {
  waiting: WaitingLead[];
  followUps: FollowUpLead[];
  recoveredCount: number;
  notInterestedCount: number;
  upcoming: UpcomingBooking[];
  upcomingKind: "citas" | "visitas" | "reservas" | null;
}

function daysBetween(from: string, to: Date): number {
  return Math.floor((to.getTime() - new Date(from).getTime()) / (24 * 60 * 60_000));
}

/**
 * Seguimiento es transversal a todos los rubros: se arma íntegramente desde
 * whatsapp_sessions/whatsapp_messages (existen para cualquier business_type),
 * sin necesitar ninguna columna nueva. "Recuperado" se infiere comparando
 * followed_up_at contra el mensaje del cliente más reciente de esa sesión —
 * no hay una migración que marque "este mensaje fue el seguimiento automático"
 * (ver nota en followup.ts), así que es una inferencia por horario, no un flag.
 */
export async function getSeguimientoData(supabase: SupabaseClient<Database>, businessType: BusinessType): Promise<SeguimientoData> {
  const now = new Date();

  const [waitingSessionsRes, followedUpSessionsRes, notInterestedRes] = await Promise.all([
    supabase
      .from("whatsapp_sessions")
      .select("id, customer_name, customer_phone, last_message_at, interest_level")
      .neq("status", "resolved")
      .order("last_message_at", { ascending: true })
      .limit(200),
    supabase
      .from("whatsapp_sessions")
      .select("id, customer_name, customer_phone, followed_up_at")
      .not("followed_up_at", "is", null)
      .order("followed_up_at", { ascending: false })
      .limit(100),
    supabase.from("whatsapp_sessions").select("id", { count: "exact", head: true }).eq("interest_level", "no_interesado"),
  ]);

  const waitingSessions = waitingSessionsRes.data ?? [];
  const followedUpSessions = followedUpSessionsRes.data ?? [];

  // Un solo fetch de mensajes para ambos grupos: alcanza con el último
  // mensaje de cada sesión (para "quién habló último") y los mensajes del
  // cliente más recientes (para "¿respondió después del seguimiento?").
  const relevantSessionIds = [...new Set([...waitingSessions.map((s) => s.id), ...followedUpSessions.map((s) => s.id)])];

  const { data: recentMessages } = relevantSessionIds.length
    ? await supabase
        .from("whatsapp_messages")
        .select("session_id, role, created_at")
        .in("session_id", relevantSessionIds)
        .order("created_at", { ascending: false })
        .limit(2000)
    : { data: [] as { session_id: string; role: string; created_at: string }[] };

  const lastRoleBySession = new Map<string, string>();
  const lastCustomerMessageBySession = new Map<string, string>();
  for (const message of recentMessages ?? []) {
    if (!lastRoleBySession.has(message.session_id)) lastRoleBySession.set(message.session_id, message.role);
    if (message.role === "customer" && !lastCustomerMessageBySession.has(message.session_id)) {
      lastCustomerMessageBySession.set(message.session_id, message.created_at);
    }
  }

  const waiting: WaitingLead[] = waitingSessions
    .filter((s) => lastRoleBySession.get(s.id) !== "customer")
    .map((s) => ({
      sessionId: s.id,
      name: s.customer_name || s.customer_phone,
      phone: s.customer_phone,
      lastMessageAt: s.last_message_at,
      daysSilent: daysBetween(s.last_message_at, now),
      interestLevel: s.interest_level,
    }));

  const followUps: FollowUpLead[] = followedUpSessions.map((s) => {
    const lastCustomerMessageAt = lastCustomerMessageBySession.get(s.id);
    const recovered = Boolean(lastCustomerMessageAt && s.followed_up_at && lastCustomerMessageAt > s.followed_up_at);
    return {
      sessionId: s.id,
      name: s.customer_name || s.customer_phone,
      phone: s.customer_phone,
      followedUpAt: s.followed_up_at as string,
      recovered,
    };
  });

  const upcoming = await getUpcomingBookings(supabase, businessType, now);

  return {
    waiting,
    followUps,
    recoveredCount: followUps.filter((f) => f.recovered).length,
    notInterestedCount: notInterestedRes.count ?? 0,
    upcoming: upcoming.bookings,
    upcomingKind: upcoming.kind,
  };
}

async function getUpcomingBookings(
  supabase: SupabaseClient<Database>,
  businessType: BusinessType,
  now: Date
): Promise<{ bookings: UpcomingBooking[]; kind: SeguimientoData["upcomingKind"] }> {
  if (businessType === "inmobiliaria") {
    const { data } = await supabase
      .from("property_visits")
      .select("id, customer_name, customer_phone, visit_time, status")
      .in("status", ["pendiente", "confirmada"])
      .gte("visit_time", now.toISOString())
      .order("visit_time", { ascending: true })
      .limit(8);
    return {
      kind: "visitas",
      bookings: (data ?? []).map((v) => ({ id: v.id, name: v.customer_name, phone: v.customer_phone, when: v.visit_time, label: "Visita" })),
    };
  }

  if (businessType === "restaurante") {
    const { data } = await supabase
      .from("table_reservations")
      .select("id, customer_name, customer_phone, reservation_time, party_size, status")
      .in("status", ["pendiente", "asignada"])
      .gte("reservation_time", now.toISOString())
      .order("reservation_time", { ascending: true })
      .limit(8);
    return {
      kind: "reservas",
      bookings: (data ?? []).map((r) => ({
        id: r.id,
        name: r.customer_name,
        phone: r.customer_phone,
        when: r.reservation_time,
        label: `Mesa para ${r.party_size}`,
      })),
    };
  }

  if (businessType === "citas") {
    const { data } = await supabase
      .from("appointments")
      .select("id, patient_name, patient_phone, start_time, treatment, status")
      .eq("status", "scheduled")
      .gte("start_time", now.toISOString())
      .order("start_time", { ascending: true })
      .limit(8);
    return {
      kind: "citas",
      bookings: (data ?? []).map((a) => ({ id: a.id, name: a.patient_name, phone: a.patient_phone, when: a.start_time, label: a.treatment })),
    };
  }

  // "pedidos" y "llamadas" no tienen un horario futuro agendado (pedido
  // inmediato / consulta puntual) — no hay "próxima agenda" que mostrar.
  return { kind: null, bookings: [] };
}
