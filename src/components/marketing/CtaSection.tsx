"use client";

import { ArrowRightIcon } from "@phosphor-icons/react";
import { motion } from "motion/react";
import Link from "next/link";

import { Reveal } from "@/components/marketing/Reveal";

export function CtaSection() {
  return (
    <section className="border-t border-border py-20">
      <Reveal className="mx-auto max-w-2xl px-4 text-center sm:px-6">
        <h2 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">Empezá a cerrar ventas por WhatsApp hoy</h2>
        <p className="mt-3 text-muted">Creá tu cuenta, conectá tu WhatsApp y dejá que el asistente responda, agende y haga seguimiento por vos.</p>
        <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} className="mt-7 inline-block">
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Crear cuenta gratis
            <ArrowRightIcon size={16} />
          </Link>
        </motion.div>
      </Reveal>
    </section>
  );
}
