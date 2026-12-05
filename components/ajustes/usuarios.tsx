"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Camera, Copy, Ellipsis, KeyRound, LoaderCircle, MessageCircle, Pencil, RefreshCw, Search, TriangleAlert, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { reducirFoto } from "@/components/tareas/foto";
import { CamaraIne } from "./camara-ine";
import { SIEMPRE, visibleModules } from "@/lib/modulos";
import { createClient } from "@/lib/supabase/client";
import type { Role } from "@/lib/tenant";
import { coincideUsuario, randomPin, suggestUsername, validUsername } from "@/lib/usuarios";

type Member = { user_id: string; username: string | null; display_name: string | null; role: Role; areas: string[]; modulos: string[] | null };
type Staff = {
  id: string; name: string; apellido_paterno: string | null; apellido_materno: string | null;
  area: string | null; user_id: string | null; ine_frente: string | null; ine_vuelta: string | null;
};
// pin null: solo cambió el usuario; su PIN sigue igual.
type Listo = { name: string; username: string | null; pin: string | null; restaurant: string };

const ROLES: { value: Role; label: string }[] = [
  { value: "dueno", label: "Dueño" },
  { value: "jefe", label: "Jefe" },
  { value: "personal", label: "Personal" },
];
const AREAS = [
  { value: "cocina", label: "Cocina" },
  { value: "limpieza", label: "Limpieza" },
  { value: "barra", label: "Barra" },
  { value: "sala", label: "Sala" },
];
const AYUDA: Record<Role, string> = {
  dueno: "Dueño: todo, incluidos Finanzas y Ajustes.",
  jefe: "Jefe: los módulos de sus áreas; aprueba y edita. Ve Mi nómina.",
  personal: "Personal: los módulos de sus áreas; captura y consulta. Ve Mi nómina.",
};
const SEGMENTOS = [{ value: "todos", label: "Todos" }, ...AREAS, { value: "dueno", label: "Dueños" }];
const SAVE_ERROR = "No se pudo guardar. Intenta de nuevo.";
const roleLabel = (r: Role) => ROLES.find((x) => x.value === r)?.label ?? r;
const areaLabels = (a: string[]) => a.map((k) => AREAS.find((x) => x.value === k)?.label ?? k).join(", ") || "Sin áreas";
const field = "h-11 bg-white text-base";
const trigger = "w-full bg-white text-base data-[size=default]:h-11";

/** Llama a la funcion usuarios; devuelve su respuesta, o null si fallo (y muestra el mensaje de la funcion). */
async function llamar(restaurantId: string, body: Record<string, unknown>): Promise<{ usuario?: string | null } | null> {
  try {
    const { data, error } = await createClient().functions.invoke("usuarios", { body: { restaurant_id: restaurantId, ...body } });
    if (!error) return data ?? {};
    let msg = SAVE_ERROR;
    try {
      const j = await (error as { context?: Response }).context?.json();
      if (typeof j?.error === "string") msg = j.error;
    } catch {}
    toast.error(msg);
  } catch {
    toast.error(SAVE_ERROR);
  }
  return null;
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" className="size-5 accent-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

function PinField({ pin, setPin, hint }: { pin: string; setPin: (p: string) => void; hint?: string }) {
  return (
    <div className="grid gap-1 text-sm">
      <label htmlFor="u-pin">PIN (6 dígitos)</label>
      <div className="flex gap-2">
        <Input
          id="u-pin"
          className={`${field} font-mono tracking-widest placeholder:font-sans placeholder:tracking-normal`}
          inputMode="numeric"
          maxLength={6}
          value={pin}
          placeholder="Escribe o genera uno"
          autoComplete="off"
          aria-describedby={hint ? "u-pin-hint" : undefined}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        />
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setPin(randomPin())}>
          <RefreshCw strokeWidth={1.75} aria-hidden />
          {pin ? "Otro PIN" : "Generar PIN"}
        </Button>
      </div>
      {hint && <p id="u-pin-hint" className="text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Footer({ onCancel, saving, label }: { onCancel: () => void; saving: boolean; label: string }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="ghost" className="min-h-11" disabled={saving} onClick={onCancel}>Cancelar</Button>
      <Button type="submit" className="min-h-11" disabled={saving}>
        {saving && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
        {label}
      </Button>
    </div>
  );
}

/** Un lado de la INE: sube al bucket privado `ine`, guarda la ruta en la ficha, borra la foto anterior y pide a la IA revisar la nueva. */
function IneLado({ restaurantId, staffId, lado, inicial }: { restaurantId: string; staffId: string; lado: "frente" | "vuelta"; inicial: string | null }) {
  const router = useRouter();
  const { restaurante: slug } = useParams<{ restaurante: string }>();
  const [camara, setCamara] = useState(false);
  const [path, setPath] = useState(inicial);
  const [url, setUrl] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  // Revisión de la foto subida aquí; aviso undefined = revisando. Se guarda con su ruta: una respuesta vieja no pisa la foto nueva.
  const [revision, setRevision] = useState<{ path: string; aviso?: string | null } | null>(null);

  async function revisar(nueva: string) {
    setRevision({ path: nueva });
    let aviso: string | null = null;
    try {
      const res = await fetch("/api/ine/revisar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, path: nueva, lado }) });
      const j = res.ok ? await res.json() : null;
      if (j?.ok === false && typeof j.aviso === "string") aviso = j.aviso;
    } catch {} // si no se pudo revisar, no estorba
    setRevision((r) => (r?.path === nueva ? { path: nueva, aviso } : r));
  }

  useEffect(() => {
    if (!path) return;
    let vivo = true;
    createClient().storage.from("ine").createSignedUrl(path, 3600).then(({ data }) => vivo && setUrl(data?.signedUrl ?? null), () => {});
    return () => void (vivo = false);
  }, [path]);

  async function subir(foto: Blob) {
    setCamara(false);
    setSubiendo(true);
    const supabase = createClient();
    const nueva = `${restaurantId}/${staffId}/${crypto.randomUUID()}.jpg`;
    try {
      // La de la cámara ya es JPEG chico; un archivo (solo en local) se normaliza como antes.
      const jpeg = foto instanceof File || foto.size > 1_000_000 ? await reducirFoto(foto) : foto;
      const subida = await supabase.storage.from("ine").upload(nueva, jpeg, { contentType: "image/jpeg" });
      if (subida.error) throw subida.error;
      const { error } = await supabase.from("staff")
        .update(lado === "frente" ? { ine_frente: nueva } : { ine_vuelta: nueva })
        .eq("id", staffId).eq("restaurant_id", restaurantId);
      if (error) {
        void supabase.storage.from("ine").remove([nueva]).then(undefined, () => {});
        throw error;
      }
      if (path) void supabase.storage.from("ine").remove([path]).then(undefined, () => {});
      setPath(nueva);
      router.refresh();
      void revisar(nueva);
    } catch {
      toast.error("No se pudo subir la foto. Intenta de nuevo.");
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="grid content-end gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- liga firmada temporal del bucket privado */}
      {url && <img src={url} alt={`INE de ${lado}`} className="aspect-[1.586] w-full rounded-lg border border-border object-cover" />}
      {revision?.path === path && revision.aviso === undefined && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <LoaderCircle className="size-3.5 animate-spin" strokeWidth={1.75} aria-hidden />
          Revisando la foto…
        </p>
      )}
      {revision?.path === path && revision.aviso && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-ref/15 px-3 py-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {revision.aviso}
        </p>
      )}
      {camara && <CamaraIne lado={lado} onFoto={subir} onCerrar={() => setCamara(false)} />}
      <Button type="button" variant="outline" className="min-h-11" disabled={subiendo} onClick={() => setCamara(true)}>
        {subiendo ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <Camera strokeWidth={1.75} aria-hidden />}
        {path ? `Cambiar ${lado}` : `Foto de ${lado}`}
      </Button>
    </div>
  );
}

/** Alta (member null) y edicion de rol, persona, areas y secciones que ve. */
function UserForm({ restaurantId, restaurant, modules, meId, member, staff, onDone, onListo }: {
  restaurantId: string; restaurant: string; modules: string[]; meId: string; member: Member | null; staff: Staff[];
  onDone: () => void; onListo: (l: Listo) => void;
}) {
  const router = useRouter();
  const current = member ? staff.find((s) => s.user_id === member.user_id) : undefined;
  // Personas sin cuenta, mas la ligada a este usuario al editar.
  const options = staff.filter((s) => !s.user_id || s.id === current?.id).map((s) => ({ value: s.id, label: s.name }));
  const [role, setRole] = useState<Role>(member?.role ?? "personal");
  // Alex se lo dijo a Andrés (30 nov): el alta ya no ofrece Dueño; editar a un dueño sí lo muestra.
  const roles = member ? ROLES : ROLES.filter((r) => r.value !== "dueno");
  const [staffId, setStaffId] = useState(current?.id ?? "");
  const [username, setUsername] = useState(member?.username ?? "");
  // Al editar: nombre corto y apellidos de la persona ligada (o el nombre de la cuenta, si es dueño sin persona).
  const [nombre, setNombre] = useState(current?.name ?? member?.display_name ?? "");
  const [paterno, setPaterno] = useState(current?.apellido_paterno ?? "");
  const [materno, setMaterno] = useState(current?.apellido_materno ?? "");
  const llenarNombre = (s: Staff | undefined) => {
    setNombre(s?.name ?? member?.display_name ?? "");
    setPaterno(s?.apellido_paterno ?? "");
    setMaterno(s?.apellido_materno ?? "");
  };
  const [pin, setPin] = useState(() => randomPin());
  const [areas, setAreas] = useState<string[]>(member?.areas ?? []);
  // Solo quita de lo que su rol y áreas ya le dan; null = todas. Las de SIEMPRE no salen como casilla.
  const [modulos, setModulos] = useState<string[] | null>(member?.modulos ?? null);
  const secciones = visibleModules({ modules }, role, areas).filter((m) => !SIEMPRE.includes(m.key));
  const ve = (key: string) => !modulos || modulos.includes(key);
  const [saving, setSaving] = useState(false);
  const isMe = member?.user_id === meId;
  const person = role === "dueno" ? undefined : staff.find((s) => s.id === staffId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (role !== "dueno" && !staffId) return void toast.error("Elige a la persona del equipo");
    // Cuenta que entra con correo (sin usuario): no se le pide ni se manda.
    const conUsuario = !member || member.username !== null;
    if (conUsuario && !validUsername(username)) return void toast.error("Usuario de 3 a 20 letras minúsculas, números o puntos");
    if (!member && !/^\d{6}$/.test(pin)) return void toast.error("El PIN debe tener 6 dígitos");
    if (member && !nombre.trim()) return void toast.error("Escribe el nombre");
    const common = { role, areas: role === "dueno" ? [] : areas, staff_id: role === "dueno" ? undefined : staffId };
    const nombres = role === "dueno" ? { nombre } : { nombre, apellido_paterno: paterno, apellido_materno: materno };
    setSaving(true);
    let res = await llamar(
      restaurantId,
      member
        ? { action: "editar", user_id: member.user_id, ...common, ...nombres, ...(conUsuario ? { username } : {}) }
        : { action: "crear", username, pin, display_name: person?.name ?? username, ...common },
    );
    const lista = secciones.every((s) => ve(s.key)) ? null : secciones.filter((s) => ve(s.key)).map((s) => s.key);
    if (res && member && role !== "dueno" && JSON.stringify(lista) !== JSON.stringify(member.modulos)) {
      const { error } = await createClient().rpc("guardar_modulos", { p_restaurant: restaurantId, p_user: member.user_id, p_modulos: lista });
      if (error) {
        toast.error("No se pudieron guardar las secciones. Intenta de nuevo.");
        res = null;
      }
    }
    setSaving(false);
    if (!res) return;
    router.refresh();
    onDone();
    if (!member) onListo({ name: person?.name ?? username, username, pin, restaurant });
    else if (res.usuario) onListo({ name: nombre.trim(), username: res.usuario, pin: null, restaurant });
    else toast("Cambios guardados");
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-1 text-sm">
        <span id="u-rol">Rol</span>
        <Select items={roles} value={role} disabled={isMe} onValueChange={(v) => {
            if (!v) return;
            setRole(v as Role);
            if (v === "dueno") {
              setStaffId("");
              llenarNombre(undefined);
            }
          }}>
          <SelectTrigger className={trigger} aria-labelledby="u-rol"><SelectValue /></SelectTrigger>
          <SelectContent>
            {roles.map((o) => <SelectItem key={o.value} value={o.value} className="min-h-11 text-base">{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">{AYUDA[role]}</p>
      </div>
      {role !== "dueno" && (
        <div className="grid gap-1 text-sm">
          <span id="u-persona">Persona del equipo</span>
          <Select
            items={options}
            value={staffId}
            onValueChange={(v) => {
              if (!v) return;
              setStaffId(v);
              const s = staff.find((x) => x.id === v);
              if (!member && s) setUsername(suggestUsername(s.name));
              if (member) llenarNombre(s);
            }}
          >
            <SelectTrigger className={trigger} aria-labelledby="u-persona"><SelectValue placeholder="Elige a la persona" /></SelectTrigger>
            <SelectContent>
              {options.map((o) => <SelectItem key={o.value} value={o.value} className="min-h-11 text-base">{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
      {member && (
        <fieldset className="grid gap-3 text-sm">
          <legend className="sr-only">Nombre y usuario</legend>
          <label className="grid gap-1">
            Nombre(s)
            <Input className={field} value={nombre} maxLength={60} autoComplete="off" onChange={(e) => setNombre(e.target.value)} />
            <span className="text-xs text-muted-foreground">Así sale en toda la app.</span>
          </label>
          {role !== "dueno" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                Apellido paterno
                <Input className={field} value={paterno} maxLength={40} autoComplete="off" onChange={(e) => setPaterno(e.target.value)} />
              </label>
              <label className="grid gap-1">
                Apellido materno
                <Input className={field} value={materno} maxLength={40} autoComplete="off" onChange={(e) => setMaterno(e.target.value)} />
              </label>
              <p className="text-xs text-muted-foreground sm:col-span-2">El nombre completo sale en su recibo de nómina.</p>
            </div>
          )}
          {member.username !== null && (
            <label className="grid gap-1">
              Usuario
              <Input
                className={field}
                value={username}
                autoCapitalize="none"
                autoComplete="off"
                aria-describedby="u-usuario-hint"
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
              />
              <span id="u-usuario-hint" className="text-xs text-muted-foreground">Si lo cambias, entra con el usuario nuevo y el mismo PIN.</span>
            </label>
          )}
        </fieldset>
      )}
      {person && (
        // key: al cambiar de persona se reinician las fotos.
        <fieldset key={person.id} className="grid gap-1 text-sm">
          <legend className="mb-1">INE (opcional)</legend>
          <p className="mb-1 text-xs text-muted-foreground">Acomoda la INE dentro del recuadro; que se vea completa y la firma.</p>
          <div className="grid grid-cols-2 gap-3">
            <IneLado restaurantId={restaurantId} staffId={person.id} lado="frente" inicial={person.ine_frente} />
            <IneLado restaurantId={restaurantId} staffId={person.id} lado="vuelta" inicial={person.ine_vuelta} />
          </div>
          <p className="text-xs text-muted-foreground">Se guarda privada; solo tú la puedes ver.</p>
        </fieldset>
      )}
      {!member && (
        <>
          <label className="grid gap-1 text-sm">
            Usuario
            <Input
              className={field}
              value={username}
              autoCapitalize="none"
              autoComplete="off"
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
            />
          </label>
          <PinField pin={pin} setPin={setPin} />
        </>
      )}
      {role !== "dueno" && (
        <fieldset className="grid gap-0 text-sm">
          <legend className="mb-1">Áreas</legend>
          <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-4">
            {AREAS.map((a) => (
              <Check
                key={a.value}
                checked={areas.includes(a.value)}
                onChange={(v) => setAreas(v ? [...areas, a.value] : areas.filter((x) => x !== a.value))}
              >
                {a.label}
              </Check>
            ))}
          </div>
        </fieldset>
      )}
      {member && role !== "dueno" && secciones.length > 0 && (
        <fieldset className="grid gap-0 text-sm">
          <legend className="mb-1">Qué secciones ve</legend>
          <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
            {secciones.map((s) => (
              <Check
                key={s.key}
                checked={ve(s.key)}
                onChange={(v) => setModulos(secciones.map((x) => x.key).filter((k) => (k === s.key ? v : ve(k))))}
              >
                {s.label}
              </Check>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Inicio, Mi nómina y Asistencia siempre las ve. Las que quites ya no le salen en el menú ni en Inicio.</p>
        </fieldset>
      )}
      <Footer onCancel={onDone} saving={saving} label={member ? "Guardar" : "Dar de alta"} />
    </form>
  );
}

function PinForm({ restaurantId, restaurant, member, name, onDone, onListo }: {
  restaurantId: string; restaurant: string; member: Member; name: string; onDone: () => void; onListo: (l: Listo) => void;
}) {
  const router = useRouter();
  // Vacio: un PIN ya puesto parecia que el PIN se habia cambiado solo al abrir.
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!/^\d{6}$/.test(pin)) return void toast.error("El PIN debe tener 6 dígitos");
    setSaving(true);
    const res = await llamar(restaurantId, { action: "pin", user_id: member.user_id, pin });
    setSaving(false);
    if (!res) return;
    router.refresh();
    onDone();
    onListo({ name, username: res.usuario ?? null, pin, restaurant });
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <PinField
        pin={pin}
        setPin={setPin}
        hint="El PIN actual no se puede ver: se guarda cifrado. Si lo olvidó, dale uno nuevo. El actual sigue funcionando hasta que toques Cambiar PIN."
      />
      <Footer onCancel={onDone} saving={saving} label="Cambiar PIN" />
    </form>
  );
}

function BajaForm({ restaurantId, member, name, onDone }: { restaurantId: string; member: Member; name: string; onDone: () => void }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function baja() {
    setSaving(true);
    const ok = await llamar(restaurantId, { action: "baja", user_id: member.user_id });
    setSaving(false);
    if (!ok) return;
    router.refresh();
    onDone();
    toast(`Se dio de baja a ${name}`);
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm">¿Dar de baja a {name}? Ya no podrá entrar. Sus recibos se quedan.</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" className="min-h-11" disabled={saving} onClick={onDone}>Cancelar</Button>
        <Button variant="destructive" className="min-h-11" disabled={saving} onClick={baja}>
          {saving && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
          Dar de baja
        </Button>
      </div>
    </div>
  );
}

function ListoDialog({ listo, onClose }: { listo: Listo | null; onClose: () => void }) {
  const usuario = listo?.username ?? "tu correo de siempre";
  const texto = !listo
    ? ""
    : listo.pin === null
      ? [
          `Hola, ${listo.name}. Cambió tu usuario de ${listo.restaurant}:`,
          "",
          `Usuario: ${usuario}`,
          "Tu PIN es el mismo.",
          "",
          `Entra aquí: ${location.origin}/login`,
        ].join("\n")
      : [
          `Hola, ${listo.name}. Esta es tu cuenta de ${listo.restaurant}:`,
          "",
          `Usuario: ${usuario}`,
          `PIN: ${listo.pin}`,
          "",
          `Entra aquí: ${location.origin}/login`,
          "Guarda tu PIN y no se lo pases a nadie.",
        ].join("\n");
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      toast("Copiado");
    } catch {
      toast.error("No se pudo copiar");
    }
  }
  return (
    <Dialog open={!!listo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Listo</DialogTitle>
          <DialogDescription>
            {listo?.pin === null
              ? `Avísale a ${listo.name}: desde ahora entra con este usuario. Su PIN sigue igual.`
              : `Dáselos a ${listo?.name}. Este PIN no se vuelve a mostrar.`}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-lg">
          <dt className="text-muted-foreground">Usuario:</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">{listo?.username ?? "su correo de siempre"}</dd>
          {listo?.pin !== null && (
            <>
              <dt className="text-muted-foreground">PIN:</dt>
              <dd className="font-mono font-semibold tracking-widest">{listo?.pin}</dd>
            </>
          )}
        </dl>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" className="min-h-11" onClick={copiar}>
            <Copy strokeWidth={1.75} aria-hidden />
            Copiar
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener")}
          >
            <MessageCircle strokeWidth={1.75} aria-hidden />
            Mandar por WhatsApp
          </Button>
        </div>
        <Button className="min-h-11" onClick={onClose}>Cerrar</Button>
      </DialogContent>
    </Dialog>
  );
}

type Modo = { kind: "alta" } | { kind: "editar" | "pin" | "baja"; member: Member } | null;

/** `soporte`: cuentas de Soporte (settings.sin_asistente). El dueño no las puede dar de baja: esa baja borraría la cuenta completa. */
export function Usuarios({ restaurantId, restaurantName = "el restaurante", modules, meId, members, staff, soporte = [] }: {
  restaurantId: string; restaurantName?: string; modules: string[]; meId: string; members: Member[]; staff: Staff[]; soporte?: string[];
}) {
  const [modo, setModo] = useState<Modo>(null);
  const [listo, setListo] = useState<Listo | null>(null);
  const [texto, setTexto] = useState("");
  const [segmento, setSegmento] = useState("todos");
  const nameOf = (m: Member) => staff.find((s) => s.user_id === m.user_id)?.name ?? m.display_name ?? m.username ?? "Sin nombre";
  const sorted = [...members].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "es"));
  const close = () => setModo(null);
  const member = modo && modo.kind !== "alta" ? modo.member : null;
  const title =
    modo?.kind === "alta" ? "Dar de alta usuario" : modo?.kind === "editar" ? "Editar usuario" : modo?.kind === "pin" ? "Cambiar PIN" : modo?.kind === "baja" ? "Dar de baja" : ""; // vacío mientras se cierra

  const visibles = sorted.filter((m) => coincideUsuario({ ...m, nombre: nameOf(m) }, texto, segmento));

  return (
    <section className="surface grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">
          Usuarios <span className="font-sans text-sm text-muted-foreground">({members.length})</span>
        </h2>
        <Button className="min-h-11" onClick={() => setModo({ kind: "alta" })}>
          <UserPlus strokeWidth={1.75} aria-hidden />
          Dar de alta usuario
        </Button>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        <Input
          className="h-11 bg-white pl-9 text-base"
          type="search"
          placeholder="Buscar por nombre o usuario"
          aria-label="Buscar usuario"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por área">
        {SEGMENTOS.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={segmento === s.value}
            onClick={() => setSegmento(s.value)}
            className="min-h-9 rounded-full border border-brand/45 bg-cream/60 px-3 text-sm text-brand transition-colors hover:bg-cream aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {s.label}
          </button>
        ))}
      </div>
      <ul className="max-h-[26rem] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-white/60">
        {visibles.map((m) => {
          const s = staff.find((x) => x.user_id === m.user_id);
          return (
            <li key={m.user_id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className="truncate font-medium">{nameOf(m)}</span>
                  {s && !(s.ine_frente && s.ine_vuelta) && (
                    <span className="shrink-0 rounded-full border border-border px-2 text-xs text-muted-foreground">Falta INE</span>
                  )}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {m.username ?? "Entra con correo"} · {roleLabel(m.role)}
                  {m.role !== "dueno" && ` · ${areaLabels(m.areas)}`}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Opciones de ${nameOf(m)}`}
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl outline-none transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <Ellipsis className="size-5" strokeWidth={1.75} aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="glass w-48 p-1.5">
                  {m.role !== "dueno" && m.user_id !== meId && (
                    <DropdownMenuItem className="h-11 gap-2.5 rounded-lg px-2" onClick={() => setModo({ kind: "pin", member: m })}>
                      <KeyRound className="size-5" strokeWidth={1.75} aria-hidden />
                      Cambiar PIN
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem className="h-11 gap-2.5 rounded-lg px-2" onClick={() => setModo({ kind: "editar", member: m })}>
                    <Pencil className="size-5" strokeWidth={1.75} aria-hidden />
                    Editar
                  </DropdownMenuItem>
                  {m.user_id !== meId && !soporte.includes(m.user_id) && (
                    <DropdownMenuItem className="h-11 gap-2.5 rounded-lg px-2" onClick={() => setModo({ kind: "baja", member: m })}>
                      <UserMinus className="size-5" strokeWidth={1.75} aria-hidden />
                      Dar de baja
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
        {visibles.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nadie coincide con la búsqueda.</li>}
      </ul>
      <Dialog open={!!modo} onOpenChange={(o) => !o && close()}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{member ? nameOf(member) : modo ? "Crea la cuenta y dale su PIN a la persona." : ""}</DialogDescription>
          </DialogHeader>
          {(modo?.kind === "alta" || modo?.kind === "editar") && (
            <UserForm
              restaurantId={restaurantId}
              restaurant={restaurantName}
              modules={modules}
              meId={meId}
              member={member}
              staff={staff}
              onDone={close}
              onListo={setListo}
            />
          )}
          {modo?.kind === "pin" && (
            <PinForm
              restaurantId={restaurantId}
              restaurant={restaurantName}
              member={modo.member}
              name={nameOf(modo.member)}
              onDone={close}
              onListo={setListo}
            />
          )}
          {modo?.kind === "baja" && <BajaForm restaurantId={restaurantId} member={modo.member} name={nameOf(modo.member)} onDone={close} />}
        </DialogContent>
      </Dialog>
      <ListoDialog listo={listo} onClose={() => setListo(null)} />
    </section>
  );
}
