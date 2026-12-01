"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { GlassPanel } from "@/components/glass";
import { Pendiente } from "@/components/shell/app-sidebar";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { isActive, visibleModules } from "@/lib/modulos";
import type { Restaurant, Role } from "@/lib/tenant";
import { cn } from "@/lib/utils";

const item =
  "relative flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium text-muted-foreground outline-none transition-colors focus-visible:outline-2 focus-visible:outline-primary";

export function BottomNav({ restaurant, role, areas, modulos, badges = {} }: { restaurant: Restaurant; role: Role; areas: string[]; modulos?: string[] | null; badges?: Partial<Record<string, number>> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const mods = visibleModules(restaurant, role, areas, modulos);
  const main = mods.filter((m) => m.mobile);
  const more = mods.filter((m) => !m.mobile);
  const moreActive = more.some((m) => isActive(pathname, m.href(restaurant.slug)));
  const morePending = more.reduce((n, m) => n + (badges[m.key] ?? 0), 0); // p. ej. Mi nómina vive en "Más"

  return (
    <nav
      aria-label="Módulos"
      // El fondo se desvanece hacia arriba: debajo y a los lados de la barra ya no se ve pasar la página.
      className="fixed inset-x-0 bottom-0 z-30 bg-linear-to-t from-background from-55% to-transparent px-3 pt-5 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:hidden"
    >
      <GlassPanel className="mx-auto flex max-w-md items-stretch gap-1 p-1.5">
        {main.map((m) => {
          const href = m.href(restaurant.slug);
          const active = isActive(pathname, href);
          return (
            <Link
              key={m.key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(item, active && "text-primary")}
            >
              <NavItemBody icon={m.icon} label={m.label} active={active} pending={badges[m.key]} />
            </Link>
          );
        })}
        {more.length > 0 && (
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger className={cn(item, moreActive && "text-primary")}>
              <NavItemBody icon={Ellipsis} label="Más" active={moreActive} pending={morePending} />
            </SheetTrigger>
            <SheetContent
              side="bottom"
              className="glass gap-0 p-2 data-[side=bottom]:inset-x-3 data-[side=bottom]:bottom-[max(env(safe-area-inset-bottom),0.75rem)]"
            >
              <SheetHeader className="px-3 pt-3 pb-2">
                <SheetTitle className="font-display text-2xl font-bold">Más</SheetTitle>
              </SheetHeader>
              <ul className="grid gap-1">
                {more.map((m) => {
                  const href = m.href(restaurant.slug);
                  const active = isActive(pathname, href);
                  return (
                    <li key={m.key}>
                      <Link
                        href={href}
                        // replace: la página nueva toma el lugar de la ventana en el historial; "atrás" no regresa a "Más".
                        replace
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex h-12 items-center gap-3 rounded-xl px-3 text-[0.9375rem] outline-none transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary",
                          active && "bg-primary/10 font-medium text-primary",
                        )}
                      >
                        <m.icon className="size-5" strokeWidth={1.75} aria-hidden />
                        {m.label}
                        <Pendiente n={badges[m.key]} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </SheetContent>
          </Sheet>
        )}
      </GlassPanel>
    </nav>
  );
}

function NavItemBody({ icon: Icon, label, active, pending }: { icon: LucideIcon; label: string; active: boolean; pending?: number }) {
  const reduce = useReducedMotion();
  return (
    <>
      {active && (
        <motion.span
          layoutId="bottom-nav-active"
          className="absolute inset-0 -z-10 rounded-xl bg-primary/10"
          transition={reduce ? { duration: 0 } : { type: "spring", bounce: 0.15, duration: 0.35 }}
        />
      )}
      <Icon className="size-5" strokeWidth={1.75} aria-hidden />
      <span className="truncate">{label}</span>
      <Pendiente n={pending} className="absolute top-1.5 right-[calc(50%-1.1rem)]" />
    </>
  );
}
