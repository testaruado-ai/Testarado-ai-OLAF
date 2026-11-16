import { notFound } from "next/navigation";
import { QrPantalla } from "@/components/asistencia/qr-pantalla";
import { getTenant } from "@/lib/tenant";

// Fuera del layout de [restaurante]: pantalla completa, sin navegación, para la tablet de la entrada.
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { restaurant, membership } = await getTenant((await params).slug);
  if (membership.role !== "dueno" && membership.role !== "jefe") notFound();
  return <QrPantalla slug={restaurant.slug} restaurantId={restaurant.id} timezone={restaurant.settings.timezone} />;
}
