/** Versión publicada: cambia con cada despliegue de Vercel. En la computadora es "local". Solo en el servidor. */
export const versionServidor = () => process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "local";

/** Hay versión nueva si la publicada es otra (en la computadora nunca se avisa). */
export const esNueva = (actual: string, publicada: unknown) =>
  actual !== "local" && typeof publicada === "string" && publicada !== "" && publicada !== actual;
