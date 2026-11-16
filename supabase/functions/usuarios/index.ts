// Edge Function `usuarios`: el dueño crea, edita, cambia PIN y da de baja cuentas del equipo.
// Usa la llave maestra (SUPABASE_SERVICE_ROLE_KEY, solo existe en el entorno de la función).
// Nunca registra el PIN ni el cuerpo de la petición.
import { createClient } from "npm:@supabase/supabase-js@2";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

// Deben mantenerse iguales a lib/usuarios.ts (Deno no puede importarlo desde la app Next).
const LOGIN_DOMAIN = "equipo.invalid";
const validUsername = (u: string) => /^(?!\.)(?!.*\.\.)[a-z0-9.]{3,20}(?<!\.)$/.test(u);
const PIN_RE = /^\d{6}$/;

const ROLES = ["dueno", "jefe", "personal"];
const AREAS = ["cocina", "limpieza", "barra", "sala"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERIC = "No se pudo guardar. Intenta de nuevo.";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const fail = (status: number, msg: string): never => {
  throw new HttpError(status, msg);
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any
type Body = Record<string, any>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Método no permitido" });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let b: Body;
    try {
      b = await req.json();
    } catch {
      return reply(400, { error: "Petición inválida" });
    }
    if (!b || typeof b !== "object") return reply(400, { error: "Petición inválida" });

    // Quién llama: su JWT, y que sea dueño de ese restaurante.
    const { data: u } = await anon.auth.getUser();
    const caller = u?.user?.id;
    if (!caller) return reply(401, { error: "Sesión inválida" });
    const rid = b.restaurant_id;
    if (typeof rid !== "string" || !UUID_RE.test(rid)) return reply(400, { error: "Datos inválidos" });
    const { data: me } = await admin
      .from("memberships").select("role").eq("user_id", caller).eq("restaurant_id", rid).maybeSingle();
    if (me?.role !== "dueno") return reply(403, { error: "Solo el dueño puede hacer esto" });

    const ctx = { admin, rid, caller };
    switch (b.action) {
      case "crear": return reply(200, await crear(ctx, b));
      case "pin": return reply(200, await cambiarPin(ctx, b));
      case "editar": return reply(200, await editar(ctx, b));
      case "baja": return reply(200, await baja(ctx, b));
      default: return reply(400, { error: "Acción inválida" });
    }
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error("usuarios: error inesperado", (e as Error)?.name); // sin detalles: podrían traer datos
    return reply(500, { error: GENERIC });
  }
});

type Ctx = { admin: SupabaseClient; rid: string; caller: string };

// Cualquier error de base de datos inesperado: se registra solo el código.
function dbCheck(error: { code?: string } | null) {
  if (error) {
    console.error("usuarios: db", error.code ?? "?");
    fail(500, GENERIC);
  }
}

function checkRoleAreas(b: Body) {
  if (!ROLES.includes(b.role)) fail(400, "Rol inválido");
  if (!Array.isArray(b.areas) || !b.areas.every((a: unknown) => AREAS.includes(a as string))) {
    fail(400, "Áreas inválidas");
  }
}

function checkUserId(b: Body): string {
  if (typeof b.user_id !== "string" || !UUID_RE.test(b.user_id)) fail(400, "Datos inválidos");
  return b.user_id;
}

// Persona del equipo: del restaurante, activa y libre (o ya ligada a `owner`).
async function checkStaff(c: Ctx, staffId: unknown, owner?: string) {
  if (typeof staffId !== "string" || !UUID_RE.test(staffId)) fail(400, "Elige a la persona del equipo");
  const { data, error } = await c.admin
    .from("staff").select("id, user_id").eq("id", staffId).eq("restaurant_id", c.rid).eq("active", true)
    .maybeSingle();
  dbCheck(error);
  if (!data) fail(400, "Persona del equipo no válida");
  if (data!.user_id && data!.user_id !== owner) fail(409, "Esa persona ya tiene cuenta");
}

async function memberOf(c: Ctx, userId: string) {
  const { data, error } = await c.admin
    .from("memberships").select("role").eq("user_id", userId).eq("restaurant_id", c.rid).maybeSingle();
  dbCheck(error);
  if (!data) fail(404, "Usuario no encontrado");
  return data!.role as string;
}

// No se puede dejar el restaurante sin dueño.
async function noEsUltimoDueno(c: Ctx) {
  const { count, error } = await c.admin
    .from("memberships").select("user_id", { count: "exact", head: true })
    .eq("restaurant_id", c.rid).eq("role", "dueno");
  dbCheck(error);
  if ((count ?? 0) <= 1) fail(409, "Debe quedar al menos un dueño");
}

// Cuántas membresías tiene la cuenta en otros restaurantes.
async function enOtrosRestaurantes(c: Ctx, userId: string) {
  const { count, error } = await c.admin
    .from("memberships").select("user_id", { count: "exact", head: true })
    .eq("user_id", userId).neq("restaurant_id", c.rid);
  dbCheck(error);
  return count ?? 0;
}

async function crear(c: Ctx, b: Body) {
  const username = typeof b.username === "string" ? b.username : "";
  const name = typeof b.display_name === "string" ? b.display_name.trim() : "";
  if (!validUsername(username)) fail(400, "Usuario inválido");
  if (typeof b.pin !== "string" || !PIN_RE.test(b.pin)) fail(400, "El PIN debe tener 6 dígitos");
  if (name.length < 1 || name.length > 80) fail(400, "Escribe el nombre");
  checkRoleAreas(b);
  const ligar = b.role !== "dueno";
  if (ligar) await checkStaff(c, b.staff_id);

  const dup = await c.admin.from("memberships").select("user_id", { count: "exact", head: true }).eq("username", username);
  dbCheck(dup.error);
  if ((dup.count ?? 0) > 0) fail(409, "Ese usuario ya existe");

  const { data, error } = await c.admin.auth.admin.createUser({
    email: `${username}@${LOGIN_DOMAIN}`,
    password: b.pin,
    email_confirm: true,
  });
  if (error || !data.user) {
    const code = (error as { code?: string })?.code;
    if (code === "email_exists" || (!code && error?.status === 422)) fail(409, "Ese usuario ya existe");
    if (code === "email_address_invalid" || code === "validation_failed") fail(400, "Ese usuario no se puede usar");
    console.error("usuarios: createUser", code ?? error?.status ?? "?");
    fail(500, GENERIC);
  }
  const id = data!.user!.id;

  try {
    const m = await c.admin.from("memberships").insert({
      user_id: id, restaurant_id: c.rid, role: b.role, areas: b.areas, display_name: name, username,
    });
    dbCheck(m.error);
    if (ligar) {
      // `user_id is null` evita pisar a quien ligó la persona entre la revisión y ahora.
      const s = await c.admin.from("staff").update({ user_id: id })
        .eq("id", b.staff_id).eq("restaurant_id", c.rid).is("user_id", null).select("id");
      dbCheck(s.error);
      if (!s.data?.length) fail(409, "Esa persona ya tiene cuenta");
    }
  } catch (e) {
    const r = await c.admin.auth.admin.deleteUser(id); // deshace: la membresía se va en cascada
    if (r.error) console.error("usuarios: rollback", (r.error as { code?: string }).code ?? r.error.status ?? "?");
    throw e;
  }
  return { ok: true, user_id: id, username };
}

async function cambiarPin(c: Ctx, b: Body) {
  const userId = checkUserId(b);
  if (typeof b.pin !== "string" || !PIN_RE.test(b.pin)) fail(400, "El PIN debe tener 6 dígitos");
  const rol = await memberOf(c, userId);
  // Cuenta compartida con otro restaurante: no se toma por la contraseña.
  if (await enOtrosRestaurantes(c, userId)) fail(409, "Esa cuenta también es de otro restaurante");
  if (rol === "dueno" && userId !== c.caller) fail(409, "No puedes cambiar el PIN de otro dueño");
  const sufijo = `@${LOGIN_DOMAIN}`;
  const { data: au, error: ge } = await c.admin.auth.admin.getUserById(userId);
  if (ge || !au?.user) {
    console.error("usuarios: getUser", (ge as { code?: string } | null)?.code ?? ge?.status ?? "?");
    fail(500, GENERIC);
  }
  const { data: mem, error: me } = await c.admin
    .from("memberships").select("username").eq("user_id", userId).eq("restaurant_id", c.rid).maybeSingle();
  dbCheck(me);
  const username = mem?.username as string | null | undefined;
  let email = au!.user!.email ?? "";
  const attrs: { password: string; email?: string; email_confirm?: boolean } = { password: b.pin };
  // Cuenta vieja con correo real: se pasa al correo interno para que "usuario + PIN" funcione al entrar.
  if (rol !== "dueno" && username && !email.endsWith(sufijo)) {
    email = `${username}${sufijo}`;
    attrs.email = email;
    attrs.email_confirm = true;
  }
  const { error } = await c.admin.auth.admin.updateUserById(userId, attrs);
  if (error) {
    const code = (error as { code?: string }).code;
    if (attrs.email && (code === "email_exists" || (!code && error.status === 422))) fail(409, "Ese usuario ya existe");
    console.error("usuarios: updateUser", code ?? error.status ?? "?");
    fail(500, GENERIC);
  }
  return { ok: true, usuario: email.endsWith(sufijo) ? username ?? null : null };
}

async function editar(c: Ctx, b: Body) {
  const userId = checkUserId(b);
  checkRoleAreas(b);
  const actual = await memberOf(c, userId);
  if (actual === "dueno" && b.role !== "dueno") {
    if (userId === c.caller) fail(409, "No te puedes quitar el rol de dueño");
    await noEsUltimoDueno(c);
  }
  const ligar = b.role !== "dueno";
  if (ligar) await checkStaff(c, b.staff_id, userId);

  const m = await c.admin.from("memberships").update({ role: b.role, areas: b.areas })
    .eq("user_id", userId).eq("restaurant_id", c.rid);
  dbCheck(m.error);

  // Desliga la persona anterior (o todas, si ahora es dueño) y liga la nueva.
  let q = c.admin.from("staff").update({ user_id: null }).eq("restaurant_id", c.rid).eq("user_id", userId);
  if (ligar) q = q.neq("id", b.staff_id);
  dbCheck((await q).error);
  if (ligar) {
    const s = await c.admin.from("staff").update({ user_id: userId })
      .eq("id", b.staff_id).eq("restaurant_id", c.rid)
      .or(`user_id.is.null,user_id.eq.${userId}`).select("id");
    dbCheck(s.error);
    if (!s.data?.length) fail(409, "Esa persona ya tiene cuenta");
  }
  return { ok: true };
}

async function baja(c: Ctx, b: Body) {
  const userId = checkUserId(b);
  if (userId === c.caller) fail(409, "No te puedes dar de baja");
  const rol = await memberOf(c, userId);
  if (rol === "dueno") await noEsUltimoDueno(c);

  if (!(await enOtrosRestaurantes(c, userId))) {
    // Solo vivía aquí: se borra la cuenta; membresía y ligue se van por la llave foránea.
    const d = await c.admin.auth.admin.deleteUser(userId);
    if (d.error) {
      console.error("usuarios: deleteUser", (d.error as { code?: string }).code ?? d.error.status ?? "?");
      fail(500, GENERIC);
    }
  } else {
    const s = await c.admin.from("staff").update({ user_id: null }).eq("restaurant_id", c.rid).eq("user_id", userId);
    dbCheck(s.error);
    const m = await c.admin.from("memberships").delete().eq("user_id", userId).eq("restaurant_id", c.rid);
    dbCheck(m.error);
  }
  return { ok: true };
}
