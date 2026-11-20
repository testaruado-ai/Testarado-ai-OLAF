import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BotonPantallaQr } from "@/components/asistencia/boton-pantalla-qr";
import { Marcar, type MiAsistencia } from "@/components/asistencia/marcar";
import { PageHeader } from "@/components/shell/page-header";
import { createClient } from "@/lib/supabase/server";
import { asistenciaCfg } from "@/lib/reglas/asistencia";
import { getTenant, requireModule } from "@/lib/tenant";

export default async function Page({ params, searchParams }: { params: Promise<{ restaurante: string }>; searchParams: Promise<{ qr?: string }> }) {
  const slug = (await params).restaurante;
  // El dueño no marca: el QR y el pase lo traen aquí, y su lugar es Finanzas.
  if ((await getTenant(slug)).membership.role === "dueno") redirect(`/${slug}/finanzas?seccion=asistencia`);
  const { restaurant, membership } = await requireModule(slug, "asistencia");
  const vencido = (await searchParams).qr === "vencido";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mi_asistencia", { p_restaurant: restaurant.id });
  const pase = (await cookies()).get("pase_qr")?.value ?? null;

  return (
    <>
      <PageHeader title="Asistencia" subtitle="Tu entrada y tu salida" />
      {vencido && (
        <p role="alert" className="surface mb-4 max-w-md p-4 text-sm font-medium">Ese QR ya cambió. Escanéalo otra vez.</p>
      )}
      {error || !data ? (
        <p className="surface p-6 text-center text-muted-foreground">
          {error ? "No se pudo cargar tu asistencia. Intenta de nuevo." : "No tienes asistencia en este restaurante."}
        </p>
      ) : (
        <Marcar
          restaurantId={restaurant.id}
          slug={slug}
          data={data as unknown as MiAsistencia}
          pase={pase}
          brandColor={restaurant.brand.primary}
          timezone={restaurant.settings.timezone}
          medioH={asistenciaCfg(restaurant.settings).medio_h}
        />
      )}
      {membership.role === "jefe" && (
        <div className="surface mt-4 grid max-w-md gap-2 p-4">
          <BotonPantallaQr slug={slug}>Mostrar QR en este aparato</BotonPantallaQr>
          <p className="text-sm text-muted-foreground">Este aparato se queda en el QR y aquí se cierra tu sesión. Para salir: tu usuario y PIN.</p>
        </div>
      )}
    </>
  );
}
