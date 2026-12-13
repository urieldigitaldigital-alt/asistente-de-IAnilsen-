import {
  ArrowRightIcon,
  CalendarCheckIcon,
  ChatsCircleIcon,
  ClockCounterClockwiseIcon,
  CookingPotIcon,
  ForkKnifeIcon,
  HouseLineIcon,
  PhoneCallIcon,
  WarningCircleIcon,
  WhatsappLogoIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";

import { CallsChart } from "@/components/dashboard/CallsChart";
import { InquiriesList } from "@/components/dashboard/InquiriesList";
import { IntegrationStatus } from "@/components/dashboard/IntegrationStatus";
import { QuickActions } from "@/components/dashboard/QuickActions";
import { RecentActivity } from "@/components/dashboard/RecentActivity";
import { Card } from "@/components/ui/Card";
import { StatGrid, StatItem } from "@/components/ui/StatGrid";
import { StatTile } from "@/components/ui/StatTile";
import { getDashboardData } from "@/lib/dashboardData";
import { createClient } from "@/lib/supabase/server";
import { getWhatsappCredentialsSummary } from "@/lib/whatsapp/credentials";

export const metadata: Metadata = { title: "Dashboard — Asistente Nilsen IA" };

export default async function DashboardPage() {
  const supabase = await createClient();
  const [data, { data: clinic }] = await Promise.all([
    getDashboardData(supabase),
    supabase.from("clinics").select("id").single(),
  ]);
  const whatsappSummary = clinic ? await getWhatsappCredentialsSummary(clinic.id, supabase) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-medium">Dashboard</h1>
        <p className="text-sm text-muted">Resumen de la actividad del asistente de WhatsApp.</p>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold">Accesos rápidos</h2>
        <QuickActions businessType={data.businessType} />
      </div>

      <StatGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatItem>
          <StatTile icon={WhatsappLogoIcon} label="Mensajes hoy" value={String(data.whatsappMessagesToday)} />
        </StatItem>
        <StatItem>
          <StatTile icon={ChatsCircleIcon} label="Conversaciones activas" value={String(data.whatsappConversationsActive)} />
        </StatItem>
        {data.businessType === "pedidos" || data.businessType === "restaurante" ? (
          <>
            <StatItem>
              <StatTile icon={ForkKnifeIcon} label="Pedidos hoy" value={String(data.ordersToday)} />
            </StatItem>
            <StatItem>
              <StatTile icon={CookingPotIcon} label="En preparación" value={String(data.ordersInPreparation)} />
            </StatItem>
          </>
        ) : data.businessType === "llamadas" ? (
          <>
            <StatItem>
              <StatTile icon={PhoneCallIcon} label="Consultas hoy" value={String(data.inquiriesToday)} />
            </StatItem>
            <StatItem>
              <StatTile icon={WarningCircleIcon} label="Sin contactar" value={String(data.inquiriesPending)} />
            </StatItem>
          </>
        ) : data.businessType === "inmobiliaria" ? (
          <StatItem>
            <StatTile icon={HouseLineIcon} label="Visitas pendientes" value={String(data.visitsScheduled)} />
          </StatItem>
        ) : (
          <StatItem>
            <StatTile icon={CalendarCheckIcon} label="Citas agendadas" value={String(data.appointmentsScheduled)} />
          </StatItem>
        )}
      </StatGrid>

      <StatGrid className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatItem>
          <StatTile icon={ClockCounterClockwiseIcon} label="Esperando respuesta" value={String(data.whatsappNeedsFollowUp)} />
        </StatItem>
        <StatItem>
          <a href="/seguimiento" className="block h-full">
            <Card className="flex h-full items-center justify-between gap-3 transition-colors hover:bg-black/5 dark:hover:bg-white/5">
              <div>
                <p className="text-sm font-medium">Ver seguimiento completo</p>
                <p className="text-xs text-muted">Quién te espera, seguimientos enviados y clientes recuperados.</p>
              </div>
              <ArrowRightIcon size={18} className="shrink-0 text-primary" />
            </Card>
          </a>
        </StatItem>
      </StatGrid>

      {data.businessType === "llamadas" && (
        <div>
          <h2 className="mb-3 text-sm font-semibold">Consultas</h2>
          <Card>
            <InquiriesList inquiries={data.recentInquiries} />
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-2 text-sm font-semibold">Actividad reciente</h2>
          <RecentActivity items={data.recentActivity} />
        </Card>
        <IntegrationStatus googleConnected={data.googleConnected} whatsappConnected={Boolean(whatsappSummary)} />
      </div>

      <Card>
        <h2 className="mb-4 text-sm font-semibold">Últimos 7 días</h2>
        <CallsChart
          data={data.chart}
          secondaryLabel={
            data.businessType === "pedidos" || data.businessType === "restaurante"
              ? "Pedidos"
              : data.businessType === "inmobiliaria"
                ? "Visitas"
                : data.businessType === "llamadas"
                  ? "Consultas"
                  : "Citas agendadas"
          }
        />
      </Card>
    </div>
  );
}
