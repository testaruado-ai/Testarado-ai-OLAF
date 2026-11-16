import Link from "next/link";
import { GlassPanel } from "@/components/glass";

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center px-4">
      <GlassPanel className="w-full max-w-sm p-8 text-center">
        <h1 className="font-display text-4xl leading-none">No encontramos esta página</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          La dirección no existe o tu cuenta no tiene acceso.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Volver al inicio
        </Link>
      </GlassPanel>
    </main>
  );
}
