import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { QrPantalla } from "@/components/asistencia/qr-pantalla";
import { KIOSCO } from "@/lib/kiosco";
import { slugValido } from "@/lib/qr";

// Fuera del layout de [restaurante]: pantalla completa para la tablet de la entrada. No usa sesión:
// solo el permiso de pantalla que dejó el dueño o jefe al tocar "Mostrar QR de asistencia".
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const jar = await cookies();
  // Sin bloqueo (por ejemplo, "atrás" después de Salir) no se vuelve a abrir: el QR se abre solo desde Ajustes o Asistencia.
  // Con bloqueo pero sin permiso válido se muestra la pantalla igual: dice "ya no es válida" y deja Salir
  // (redirigir aquí haría un ciclo con proxy.ts).
  if (!slugValido(slug) || jar.get(KIOSCO)?.value !== slug) {
    redirect(slugValido(slug) ? `/${slug}/inicio` : "/login", RedirectType.replace);
  }
  return <QrPantalla slug={slug} />;
}
