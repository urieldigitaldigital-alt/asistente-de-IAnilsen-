"use client";

import { ChecksIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

type ChatMessage = {
  from: "lead" | "assistant";
  text: string;
  /** Milisegundos de "escribiendo..." antes de que aparezca este mensaje del asistente. */
  typingMs?: number;
};

const SCRIPT: ChatMessage[] = [
  { from: "lead", text: "Hola! Vi el depto de 2 ambientes en Palermo, ¿sigue disponible?" },
  { from: "assistant", text: "¡Hola! Sí, sigue disponible 😊 ¿Querés coordinar una visita esta semana?", typingMs: 1400 },
  { from: "lead", text: "Dale, el jueves a la tarde puedo" },
  { from: "assistant", text: "Perfecto, te dejo el jueves 17:00 agendado ✅", typingMs: 1300 },
];

const STEP_DELAY_MS = 1000;
const BOOKED_DELAY_MS = 850;
const HOLD_MS = 3400;
const RESTART_GAP_MS = 650;

/**
 * Dramatiza la promesa del producto en vez de describirla: la misma
 * conversación que tendría un lead real, de principio a fin, en loop.
 * Con prefers-reduced-motion queda fija en el estado final (agendado).
 */
export function WhatsAppDemo() {
  const prefersReducedMotion = useReducedMotion();
  const [visibleCount, setVisibleCount] = useState(prefersReducedMotion ? SCRIPT.length : 0);
  const [typing, setTyping] = useState(false);
  const [booked, setBooked] = useState(Boolean(prefersReducedMotion));

  useEffect(() => {
    if (prefersReducedMotion) return;

    let cancelled = false;
    const timeouts: ReturnType<typeof setTimeout>[] = [];
    const after = (fn: () => void, ms: number) => {
      timeouts.push(
        setTimeout(() => {
          if (!cancelled) fn();
        }, ms)
      );
    };

    const playOnce = () => {
      setVisibleCount(0);
      setTyping(false);
      setBooked(false);

      let elapsed = 600;
      SCRIPT.forEach((message, index) => {
        if (message.from === "assistant" && message.typingMs) {
          after(() => setTyping(true), elapsed);
          elapsed += message.typingMs;
          after(() => setTyping(false), elapsed);
        }
        after(() => setVisibleCount(index + 1), elapsed);
        elapsed += STEP_DELAY_MS;
      });

      after(() => setBooked(true), elapsed + BOOKED_DELAY_MS);
      after(playOnce, elapsed + BOOKED_DELAY_MS + HOLD_MS + RESTART_GAP_MS);
    };

    playOnce();
    return () => {
      cancelled = true;
      timeouts.forEach(clearTimeout);
    };
  }, [prefersReducedMotion]);

  const visibleMessages = SCRIPT.slice(0, visibleCount);

  return (
    <div className="relative mx-auto w-[270px] select-none sm:w-[290px]">
      <div className="relative overflow-hidden rounded-[2.25rem] border-[6px] border-[#1c2127] bg-[#0b141a] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.5)]">
        <div className="absolute left-1/2 top-0 z-10 h-5 w-24 -translate-x-1/2 rounded-b-xl bg-[#1c2127]" />

        <div className="flex items-center gap-2.5 bg-[#1f2c34] px-4 pb-3 pt-7">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm">🤖</div>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[13px] font-medium text-white">Asistente Nilsen IA</p>
            <p className="text-[10.5px] text-[#8696a0]">en línea</p>
          </div>
        </div>

        <div className="flex justify-center bg-[#0b141a] px-4 pt-3">
          <span className="rounded-full bg-[#182229] px-3 py-1 text-center text-[9.5px] font-medium uppercase tracking-wide text-[#8696a0]">
            Lead desde tu anuncio de Instagram
          </span>
        </div>

        <div className="flex h-[310px] flex-col justify-end gap-2 overflow-hidden px-3 pb-4 pt-3">
          <AnimatePresence initial={false}>
            {visibleMessages.map((message, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                className={`max-w-[82%] rounded-lg px-3 py-1.5 text-[12.5px] leading-snug ${
                  message.from === "assistant" ? "ml-auto bg-[#005c4b] text-[#e9edef]" : "mr-auto bg-[#1f2c34] text-[#e9edef]"
                }`}
              >
                {message.text}
                {message.from === "assistant" && (
                  <ChecksIcon size={13} weight="bold" className="ml-1 inline-block align-text-bottom text-[#53bdeb]" />
                )}
              </motion.div>
            ))}
            {typing && (
              <motion.div
                key="typing"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mr-auto flex items-center gap-1 rounded-lg bg-[#1f2c34] px-3 py-2.5"
              >
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="h-1.5 w-1.5 rounded-full bg-[#8696a0]"
                    animate={{ opacity: [0.3, 1, 0.3] }}
                    transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
                  />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence>
        {booked && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            className="absolute -bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium shadow-lg"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">✓</span>
            Visita agendada — jueves 17:00
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
