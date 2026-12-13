"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Revela su contenido con una animación sutil cuando entra en pantalla. */
export function Reveal({ children, delayMs = 0, className = "" }: { children: ReactNode; delayMs?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      // threshold 0 (apenas 1px visible) en vez de 0.15: con scroll rápido
      // (flick en mobile) un umbral más alto podía "saltearse" por completo
      // la ventana de intersección de elementos altos, dejándolos en opacity:0
      // para siempre.
      { threshold: 0, rootMargin: "0px 0px -40px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={`reveal ${visible ? "is-visible" : ""} ${className}`} style={{ animationDelay: `${delayMs}ms` }}>
      {children}
    </div>
  );
}
