"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Download, LogOut } from "lucide-react";
import { logout } from "@/app/login/actions";
import { BotonInstalar, useInstalar } from "@/components/shell/instalar-app";
import { soltarAvisos } from "@/lib/push";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { isActive, visibleModules } from "@/lib/modulos";
import type { Membership, Restaurant } from "@/lib/tenant";
import { cn } from "@/lib/utils";

/** Punto dorado de pendientes junto al nombre de un modulo. */
export function Pendiente({ n, className }: { n?: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cn("size-2 shrink-0 rounded-full bg-ref", className)}>
      <span className="sr-only">con pendientes</span>
    </span>
  );
}

export function AppSidebar({ restaurant, membership, badges = {} }: { restaurant: Restaurant; membership: Membership; badges?: Partial<Record<string, number>> }) {
  const pathname = usePathname();

  return (
    <Sidebar collapsible="none" className="glass sticky top-3 m-3 hidden h-[calc(100svh-1.5rem)] shrink-0 md:flex">
      <SidebarHeader className="px-5 pt-6 pb-4">
        <RestaurantMark restaurant={restaurant} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Módulos">
            <SidebarMenu className="gap-1">
              {visibleModules(restaurant, membership.role, membership.areas, membership.modulos).map((m) => {
                const href = m.href(restaurant.slug);
                const active = isActive(pathname, href);
                return (
                  <SidebarMenuItem key={m.key}>
                    <SidebarMenuButton
                      render={<Link href={href} aria-current={active ? "page" : undefined} />}
                      isActive={active}
                      className="h-11 gap-3 rounded-xl px-3 text-[0.9375rem] data-active:bg-primary/10 data-active:font-medium data-active:text-primary [&_svg]:size-5"
                    >
                      <m.icon strokeWidth={1.75} aria-hidden />
                      <span>{m.label}</span>
                      <Pendiente n={badges[m.key]} />
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-2 p-3">
        <BotonInstalar />
        <UserMenu membership={membership} />
      </SidebarFooter>
    </Sidebar>
  );
}

/** Logo del restaurante, o su nombre en la tipografia display si no tiene logo. */
export function RestaurantMark({ restaurant }: { restaurant: Restaurant }) {
  if (restaurant.brand.logo_url) {
    // El logo es una URL arbitraria por restaurante; next/image pediria configurar cada dominio.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={restaurant.brand.logo_url} alt={restaurant.name} className="h-9 w-auto max-w-40 object-contain" />;
  }
  return (
    <span className="block min-w-0 truncate font-display text-2xl leading-none text-primary md:text-3xl">
      {restaurant.name}
    </span>
  );
}

const ROLE = { dueno: "Dueño", jefe: "Jefe", personal: "Personal" } as const;

const roleText = (m: Membership) =>
  m.role === "dueno" || m.areas.length === 0 ? ROLE[m.role] : `${ROLE[m.role]} · ${m.areas.join(", ")}`;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Menu de usuario: nombre, rol y "Cerrar sesión". `compact` muestra solo el avatar (celular). */
export function UserMenu({ membership, compact = false }: { membership: Membership; compact?: boolean }) {
  const name = membership.display_name ?? "Usuario";
  // En el celular no hay barra lateral: "Instalar app" va dentro de este menú.
  const { modo, instalar, dialogo } = useInstalar();
  const avatar = (
    <Avatar className="size-9">
      <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{initials(name)}</AvatarFallback>
    </Avatar>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={compact ? `Cuenta de ${name}` : undefined}
        className={cn(
          "flex h-11 items-center gap-3 rounded-xl text-left outline-none transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-popup-open:bg-primary/5",
          compact ? "w-11 justify-center" : "w-full px-2",
        )}
      >
        {avatar}
        {!compact && (
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-medium">{name}</span>
            <span className="block truncate text-xs text-muted-foreground">{roleText(membership)}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={compact ? "bottom" : "top"} align={compact ? "end" : "start"} className="glass w-56 p-1.5">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-2 py-1.5">
            <span className="block truncate text-sm font-medium text-foreground">{name}</span>
            <span className="block truncate text-xs font-normal">{roleText(membership)}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {compact && modo && (
          <DropdownMenuItem className="h-11 gap-2.5 rounded-lg px-2" onClick={instalar}>
            <Download className="size-5" strokeWidth={1.75} aria-hidden />
            Instalar app
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className="h-11 gap-2.5 rounded-lg px-2" onClick={() => void soltarAvisos().then(() => logout())}>
          <LogOut className="size-5" strokeWidth={1.75} aria-hidden />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
      {compact && dialogo}
    </DropdownMenu>
  );
}
