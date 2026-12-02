export const LOGIN_DOMAIN = "equipo.invalid";

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function loginEmail(input: string): string {
  // Quien escribe "@alma" quiere decir el usuario "alma".
  const v = input.replace(/\s/g, "").toLowerCase().replace(/^@/, "");
  return v.includes("@") ? v : `${v}@${LOGIN_DOMAIN}`;
}

/** Filtro de Ajustes › Usuarios: texto (nombre o usuario, sin acentos) y segmento ("todos", "dueno" o un área). */
export function coincideUsuario(
  u: { nombre: string; username: string | null; role: string; areas: string[] },
  texto: string,
  segmento: string,
): boolean {
  // Los dueños tienen todas las áreas: solo salen en "Dueños" (y en "Todos").
  if (segmento === "dueno" ? u.role !== "dueno" : segmento !== "todos" && (u.role === "dueno" || !u.areas.includes(segmento))) return false;
  const q = plano(texto.trim());
  return !q || plano(u.nombre).includes(q) || plano(u.username ?? "").includes(q);
}

/** Nombre(s) + apellido paterno + materno (0054): va en el recibo; en el resto de la app, solo el nombre. */
export function nombreCompleto(p: { name: string; apellido_paterno?: string | null; apellido_materno?: string | null }): string {
  return [p.name, p.apellido_paterno, p.apellido_materno].map((s) => s?.trim()).filter(Boolean).join(" ");
}

export function suggestUsername(name: string): string {
  return plano(name.trim().split(/\s+/)[0] ?? "").replace(/[^a-z0-9.]/g, "");
}

export function validUsername(u: string): boolean {
  return /^(?!\.)(?!.*\.\.)[a-z0-9.]{3,20}(?<!\.)$/.test(u);
}

export function randomPin(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, "0");
}
