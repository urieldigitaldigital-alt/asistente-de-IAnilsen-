import {
  BellRingingIcon,
  CalendarCheckIcon,
  ChatCircleTextIcon,
  GearSixIcon,
  HouseLineIcon,
  LightningIcon,
} from "@phosphor-icons/react/dist/ssr";

import { Reveal } from "@/components/marketing/Reveal";

const FEATURES = [
  {
    icon: LightningIcon,
    title: "Responde cada lead al instante",
    description: "Alguien escribe desde tu anuncio de Instagram o Facebook y el asistente le contesta en segundos, las 24 horas.",
  },
  {
    icon: CalendarCheckIcon,
    title: "Agenda la llamada o visita solo",
    description: "Consulta disponibilidad y carga la cita directo en tu Google Calendar — sin que vos tengas que coordinar nada.",
  },
  {
    icon: BellRingingIcon,
    title: "Te avisa en el celular al toque",
    description: "Notificación automática apenas hay un interesado real o una cita agendada, para que nunca te enteres tarde.",
  },
  {
    icon: ChatCircleTextIcon,
    title: "Hace seguimiento solo",
    description: "Si un lead deja de responder, el asistente le vuelve a escribir después de un par de días para no perderlo.",
  },
  {
    icon: GearSixIcon,
    title: "100% personalizable",
    description: "Editá el guion, el tono y las reglas de agendamiento desde un panel simple, sin tocar código.",
  },
  {
    icon: HouseLineIcon,
    title: "Pensado para inmobiliarias",
    description: "Y para cualquier negocio que necesite un closer automático que venda y agende por WhatsApp en vez de un vendedor atrás del celular.",
  },
];

export function Features() {
  return (
    <section id="solucion" className="border-t border-border bg-surface/50 py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">El closer automático de tus anuncios de Meta</h2>
          <p className="mt-3 text-muted">Desde el primer mensaje hasta la llamada agendada en tu calendario, todo automatizado.</p>
        </Reveal>

        <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <Reveal key={feature.title} delayMs={index * 60}>
              <div className="h-full rounded-xl border border-border bg-surface p-6 shadow-sm transition-transform hover:-translate-y-1">
                <div className="mb-4 inline-flex rounded-lg bg-primary/10 p-3 text-primary">
                  <feature.icon size={22} weight="duotone" />
                </div>
                <h3 className="font-semibold">{feature.title}</h3>
                <p className="mt-1.5 text-sm text-muted">{feature.description}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
