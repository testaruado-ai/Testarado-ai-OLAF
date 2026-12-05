import { Arranque } from "@/components/shell/arranque";
import { Saltar } from "@/components/shell/saltar";

/**
 * Entrada de la app instalada (start_url del manifiesto). Es solo la pantalla de arranque: no revisa nada, así que se
 * sirve ya hecha y se pinta al instante. Antes revisaba la sesión primero y el celular se quedaba en negro mientras tanto.
 * La sesión la revisa /entrar, que es a donde manda; la pantalla sigue puesta hasta que llega el login o Inicio.
 */
export default function Home() {
  return (
    <>
      <Arranque />
      {/* En línea: corre al llegar la página, sin esperar a que cargue el código de la app. Si se llega desde un enlace
          de la app, React no lo ejecuta (y lo avisa en desarrollo): ahí el salto lo hace <Saltar>. */}
      <script dangerouslySetInnerHTML={{ __html: 'location.replace("/entrar")' }} />
      <Saltar a="/entrar" />
    </>
  );
}
