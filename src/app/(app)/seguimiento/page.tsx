import {
  CalendarCheckIcon,
  ChatsCircleIcon,
  ClockCounterClockwiseIcon,
  SmileyXEyesIcon,
  SparkleIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";

import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatGrid, StatItem } from "@/components/ui/StatGrid";
import { StatTile } from "@/components/ui/StatTile";
import { getSeguimientoData } from "@/lib/seguimientoData";
import { createClient } from "@/lib/supabase/server";
import type { BusinessType } from "@/types/database";

export const metadata: Metadata = { title: "Seguimiento — Asistente Nilsen IA" };

const UPCOMING_TITLE: Record<NonNullable<Awaited<ReturnType<typeof getSeguimientoData>>["upcomingKind"]>, string> = {
  citas: "Próximas citas",
  visitas: "Próximas visitas",
  reservas: "Próximas reservas",
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const chars = parts.length >= 2 ? [parts[0][0], parts[1][0]] : [parts[0]?.[0] ?? "?"];
  return chars.join("").toUpperCase();
}

function formatWhen(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("es-AR", { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso)
  );
}

function formatSilence(days: number): string {
  if (days <= 0) return "Hoy";
  if (days === 1) return "Hace 1 día";
  return `Hace ${days} días`;
}

export default async function SeguimientoPage() {
  const supabase = await createClient();
  const [{ data: clinic }] = await Promise.all([supabase.from("clinics").select("timezone, business_type").single()]);
  const timeZone = clinic?.timezone ?? "America/Argentina/Buenos_Aires";
  const businessType: BusinessType = clinic?.business_type ?? "citas";

  const data = await getSeguimientoData(supabase, businessType);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-medium">Seguimiento</h1>
        <p className="text-sm text-muted">Quién te está esperando, a quién ya le siguieron el tema y quién volvió a contestar.</p>
      </div>

      <StatGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatItem>
          <StatTile icon={ChatsCircleIcon} label="Esperando respuesta" value={String(data.waiting.length)} />
        </StatItem>
        <StatItem>
          <StatTile icon={ClockCounterClockwiseIcon} label="Seguimientos enviados" value={String(data.followUps.length)} />
        </StatItem>
        <StatItem>
          <StatTile icon={SparkleIcon} label="Clientes recuperados" value={String(data.recoveredCount)} />
        </StatItem>
        <StatItem>
          <StatTile icon={SmileyXEyesIcon} label="No interesados" value={String(data.notInterestedCount)} />
        </StatItem>
      </StatGrid>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-1 text-sm font-semibold">Esperando respuesta</h2>
          <p className="mb-4 text-xs text-muted">Les escribiste y todavía no contestaron — ordenados por los que más tiempo llevan en silencio.</p>
          {data.waiting.length === 0 ? (
            <EmptyState icon={ChatsCircleIcon} title="Nadie te está esperando" description="Todas las conversaciones activas ya tienen respuesta del cliente." />
          ) : (
            <ul className="divide-y divide-border">
              {data.waiting.slice(0, 8).map((lead) => (
                <li key={lead.sessionId} className="flex items-center gap-3 py-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {initials(lead.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{lead.name}</p>
                    <a href={`tel:${lead.phone}`} className="text-xs text-muted hover:text-primary hover:underline">
                      {lead.phone}
                    </a>
                  </div>
                  <Badge tone={lead.daysSilent >= 3 ? "warning" : "neutral"}>{formatSilence(lead.daysSilent)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="mb-1 text-sm font-semibold">Seguimientos enviados</h2>
          <p className="mb-4 text-xs text-muted">El asistente les volvió a escribir después de un silencio — así sabés a quién recuperaste.</p>
          {data.followUps.length === 0 ? (
            <EmptyState
              icon={ClockCounterClockwiseIcon}
              title="Todavía no se envió ningún seguimiento"
              description="Activalo en Personalización para que el asistente vuelva a escribirle a los leads que se quedan callados."
            />
          ) : (
            <ul className="divide-y divide-border">
              {data.followUps.slice(0, 8).map((lead) => (
                <li key={lead.sessionId} className="flex items-center gap-3 py-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {initials(lead.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{lead.name}</p>
                    <a href={`tel:${lead.phone}`} className="text-xs text-muted hover:text-primary hover:underline">
                      {lead.phone}
                    </a>
                  </div>
                  <Badge tone={lead.recovered ? "success" : "neutral"}>{lead.recovered ? "Recuperado ✓" : "Sin respuesta aún"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="mb-1 text-sm font-semibold">{data.upcomingKind ? UPCOMING_TITLE[data.upcomingKind] : "Próxima agenda"}</h2>
        {data.upcomingKind === null ? (
          <p className="text-sm text-muted">Este rubro no maneja turnos con horario futuro — mirá el tablero correspondiente para ver lo pendiente.</p>
        ) : data.upcoming.length === 0 ? (
          <EmptyState icon={CalendarCheckIcon} title="No hay nada agendado todavía" description="En cuanto se confirme algo por WhatsApp, va a aparecer acá." />
        ) : (
          <ul className="divide-y divide-border">
            {data.upcoming.map((booking) => (
              <li key={booking.id} className="flex items-center gap-3 py-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {initials(booking.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{booking.name}</p>
                  <p className="text-xs text-muted">{booking.label}</p>
                </div>
                <span className="text-xs font-medium text-muted">{formatWhen(booking.when, timeZone)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
