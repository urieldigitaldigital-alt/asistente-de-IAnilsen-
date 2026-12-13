"use client";

import { ArrowRightIcon } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";

import { WhatsAppDemo } from "@/components/marketing/WhatsAppDemo";

// Ya visible al cargar la página (above the fold): la entrada se anima al
// montar (initial/animate), no con scroll-reveal — evitaría un parpadeo en lo
// primero que ve el visitante.
const lineVariants = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] as const } },
};

export function Hero() {
  return (
    <section className="relative overflow-hidden">
      {/* Degradado radial sutil en vez de filter:blur() — un blur grande
          combinado con el navbar causaba fallas de renderizado (capas en
          blanco al hacer scroll/capturar) en algunos motores. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-32 h-96"
        style={{ background: "radial-gradient(closest-side, var(--color-primary) 0%, transparent 70%)", opacity: 0.16 }}
      />

      <div className="relative mx-auto grid max-w-6xl items-center gap-16 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10">
        <div className="text-center lg:text-left">
          <motion.span
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted"
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
            </span>
            Para inmobiliarias y negocios que invierten en Meta Ads
          </motion.span>

          <motion.h1
            initial="hidden"
            animate="visible"
            transition={{ staggerChildren: 0.12 }}
            className="font-display text-4xl font-medium leading-[1.1] tracking-tight text-balance sm:text-5xl lg:text-6xl"
          >
            <motion.span variants={lineVariants} className="block">
              Convertí cada lead
            </motion.span>
            <motion.span variants={lineVariants} className="block">
              en una llamada <em className="font-display text-primary italic">agendada</em>
            </motion.span>
            <motion.span variants={lineVariants} className="block">
              automático, por WhatsApp.
            </motion.span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.5 }}
            className="mx-auto mt-6 max-w-xl text-balance text-lg text-muted lg:mx-0"
          >
            Un asistente de IA que responde cada mensaje al instante, califica al interesado y agenda la llamada o la visita
            directo en tu calendario — como un closer que nunca duerme y nunca se olvida de hacer seguimiento.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.65 }}
            className="mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
          >
            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                Crear cuenta gratis
                <ArrowRightIcon size={16} />
              </Link>
            </motion.div>
            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-5 py-3 text-sm font-semibold text-foreground hover:bg-black/5 dark:hover:bg-white/5"
              >
                Ya tengo cuenta
              </Link>
            </motion.div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto pb-4 lg:mx-0"
        >
          <WhatsAppDemo />
        </motion.div>
      </div>
    </section>
  );
}
