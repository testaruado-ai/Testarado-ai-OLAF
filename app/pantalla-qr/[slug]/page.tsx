import { cookies } from "next/headers";
import { notFound, redirect, RedirectType } from "next/navigation";
import { QrPantalla } from "@/components/asistencia/qr-pantalla";
import { KIOSCO } from "@/lib/kiosco";
import { getTenant } from "@/lib/tenant";

// Fuera del layout de [restaurante]: pantalla completa, sin navegación, para la tablet de la entrada.
// Solo el dueño; el aparato queda bloqueado aquí hasta poner su contraseña en "Salir".
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { restaurant, membership } = await getTenant((await params).slug);
  if (membership.role !== "dueno") notFound();
  // Sin bloqueo (por ejemplo, "atrás" después de Salir) no se vuelve a bloquear: el QR se abre solo con el botón de Ajustes.
  if ((await cookies()).get(KIOSCO)?.value !== restaurant.slug) redirect(`/${restaurant.slug}/ajustes`, RedirectType.replace);
  return <QrPantalla slug={restaurant.slug} restaurantId={restaurant.id} timezone={restaurant.settings.timezone} />;
}
