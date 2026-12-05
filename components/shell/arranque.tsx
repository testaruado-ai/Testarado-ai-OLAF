import { LOGO_ARRANQUE } from "./logo-arranque";

/**
 * Pantalla de arranque: lo primero que se ve al abrir la app, mientras se revisa la sesión.
 * Es solo HTML y estilo (la animación vive en globals.css) y el logo va incrustado: no tiene que bajar nada para pintarse.
 */
export function Arranque() {
  return (
    <main className="grid min-h-svh place-items-center px-4">
      <div className="grid justify-items-center gap-7">
        {/* eslint-disable-next-line @next/next/no-img-element -- incrustado a propósito: next/image lo pediría por red */}
        <img src={LOGO_ARRANQUE} alt="OLAF" width={384} height={122} className="h-14 w-auto" />
        <p className="-mt-2 text-center font-display text-xl leading-tight text-balance">Te damos la bienvenida a Olaf Osteria</p>
        <div className="h-1 w-28 overflow-hidden rounded-full bg-primary/15">
          <div className="arranque-barra h-full w-1/3 rounded-full bg-primary" />
        </div>
        <span className="sr-only" role="status">Cargando…</span>
      </div>
    </main>
  );
}
