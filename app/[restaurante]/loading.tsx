import { Skeleton } from "@/components/ui/skeleton";

/**
 * Se ve al instante al cambiar de módulo mientras el servidor arma la página.
 * Sin este archivo la pantalla se quedaba quieta hasta la respuesta y Next no podía adelantar (prefetch) los módulos.
 */
export default function Loading() {
  return (
    <div aria-busy="true">
      <span className="sr-only" role="status">Cargando…</span>
      <div className="pb-5">
        <Skeleton className="h-10 w-44 motion-reduce:animate-none md:h-12" />
        <Skeleton className="mt-3 h-4 w-60 motion-reduce:animate-none" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-32 rounded-2xl motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}
