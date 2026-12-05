import Image from "next/image";

/**
 * Pantalla de arranque: lo primero que se ve al abrir la app, mientras se revisa la sesión.
 * Es solo HTML y estilo (la animación vive en globals.css): se pinta sin esperar a que cargue el código de la app.
 * El logo lleva las mismas medidas que el del login para que el celular use la imagen que ya tiene guardada.
 */
export function Arranque() {
  return (
    <main className="grid min-h-svh place-items-center px-4">
      <div className="grid justify-items-center gap-7">
        <Image src="/brand/olaf/logotipo.png" alt="OLAF" width={1970} height={628} sizes="160px" priority className="arranque-logo h-14 w-auto" />
        <div className="h-1 w-28 overflow-hidden rounded-full bg-primary/15">
          <div className="arranque-barra h-full w-1/3 rounded-full bg-primary" />
        </div>
        <span className="sr-only" role="status">Cargando…</span>
      </div>
    </main>
  );
}
