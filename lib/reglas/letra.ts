// Cantidad con letra para recibos (pesos mexicanos): "DOS MIL NOVECIENTOS CINCO PESOS 05/100 M.N."
// "un" va apocopado porque siempre precede a "peso(s)", "mil" o "millon(es)".
const U = [
  "", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiún", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const D = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

/** 1..999 en palabras. */
function grupo(n: number): string {
  if (n === 100) return "cien";
  const r = n % 100;
  const dec = r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ` y ${U[r % 10]}` : "");
  return [C[Math.floor(n / 100)], dec].filter(Boolean).join(" ");
}

export function conLetra(n: number): string {
  const total = Math.round(n * 100);
  const ent = Math.floor(total / 100);
  const mill = Math.floor(ent / 1e6);
  const miles = Math.floor(ent / 1000) % 1000;
  const rest = ent % 1000;
  const parts = [
    mill ? (mill === 1 ? "un millón" : `${grupo(mill)} millones`) : "",
    miles ? (miles === 1 ? "mil" : `${grupo(miles)} mil`) : "",
    rest ? grupo(rest) : "",
  ].filter(Boolean);
  const words = parts.length ? parts.join(" ") : "cero";
  const de = mill && ent % 1e6 === 0 ? " de" : "";
  return `${words}${de} ${ent === 1 ? "peso" : "pesos"} ${String(total % 100).padStart(2, "0")}/100 M.N.`.toUpperCase();
}
