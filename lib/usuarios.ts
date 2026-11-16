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

// Misma regla que public.firmar_recibo: 2..80 caracteres, 2+ palabras, trae el primer nombre de la persona.
export function firmaValida(typed: string, personName: string): boolean {
  const t = typed.trim().replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 80) return false;
  const words = plano(t).split(" ");
  const first = plano(personName.trim()).split(/\s+/)[0];
  return words.length >= 2 && !!first && words.includes(first);
}
