import { versionServidor } from "@/lib/version";

// La app abierta pregunta de vez en cuando qué versión está publicada (ver components/shell/version-nueva.tsx).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ v: versionServidor() }, { headers: { "Cache-Control": "no-store" } });
}
