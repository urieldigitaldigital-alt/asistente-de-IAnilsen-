"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";

// Envuelve una grilla de StatTile (Server Components) con un stagger sutil al
// montar — el padre es "use client" pero los StatTile que recibe como
// children siguen siendo Server Components, Next.js los compone igual.
const container = { hidden: {}, visible: { transition: { staggerChildren: 0.07 } } };
const item = { hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] as const } } };

export function StatGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <motion.div initial="hidden" animate="visible" variants={container} className={className}>
      {children}
    </motion.div>
  );
}

export function StatItem({ children }: { children: ReactNode }) {
  return <motion.div variants={item}>{children}</motion.div>;
}
