"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";

const noop = () => () => {};

/** Fade + 8 px al cambiar de pagina. No anima la primera carga ni con reduced motion. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  // false en el servidor y al hidratar: el HTML inicial nunca sale invisible.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);

  return (
    <motion.div
      key={pathname}
      initial={hydrated && !reduce ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}
