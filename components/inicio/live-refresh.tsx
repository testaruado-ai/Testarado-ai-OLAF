"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useRealtime } from "@/lib/realtime";

/** Recalcula el panel en el servidor cuando el equipo cambia algo o al volver/reconectar (con debounce de 800 ms). */
export function LiveRefresh({ restaurantId }: { restaurantId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const refresh = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 800);
  };
  useRealtime("order_items", restaurantId, refresh, refresh);
  useRealtime("shortages", restaurantId, refresh, refresh);
  useRealtime("inventory_counts", restaurantId, refresh, refresh);
  useRealtime("packs", restaurantId, refresh, refresh);
  useRealtime("actividad", restaurantId, refresh, refresh);
  return null;
}
