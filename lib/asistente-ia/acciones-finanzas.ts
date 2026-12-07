import { countableDays, fillFromShifts, pagoNomina, pagoPropina, pagoSemana, propinaBloqueada, type PayRow } from "@/components/finanzas/cierre";
import { isoWeekday, pointKey } from "@/components/finanzas/types";
import { weekWhen } from "@/components/horarios/horario";
import { CATEGORIAS_OMISION, descuadre, descuadreTexto, diasPermitidos, montoValido } from "@/lib/caja";
import { money } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { restFraction } from "@/lib/reglas/nomina";
import { parseWeek, todayIso, weekDays, weekStart } from "@/lib/reglas/semana";
import { cardFee } from "@/lib/reglas/propinas";
import { daySale } from "@/lib/reglas/ventas";
import { cambio, diaCorto, dueno, encabezado, esDia, esFallo, falla, NOK, obj, schema, sdb, txt, uno } from "./ayudas";
import { leer, normalizar } from "./nombres";
import type { Accion, Ctx } from "./tipos";

// Sin parámetros con null: la API acepta pocos parámetros con unión entre los schemas estrictos; "" = no lo dijo.

const cerrado = (ctx: Ctx, dia: string) => ctx.tenant.restaurant.settings.closed_weekdays.includes(isoWeekday(dia));
/** Hoy de calendario, como Finanzas (no el día laboral). */
const hoyFinanzas = (ctx: Ctx) => todayIso(new Date(), ctx.tenant.restaurant.settings.timezone);
const lunes = (dia: string) => weekStart(new Date(`${dia}T00:00:00Z`), "UTC");
const plural = (n: number, uno1: string, varios: string) => `${n} ${n === 1 ? uno1 : varios}`;
const finito = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const MONTOS = [["Efectivo", "cash"], ["Propina en efectivo", "cash_tips"], ["Débito", "debit"], ["Propina débito", "debit_tips"], ["Crédito", "credit"], ["Propina crédito", "credit_tips"], ["Total de la terminal", "terminal_total"], ["Venta de bebidas", "bebidas"]] as const;

export const CORTE: Accion = {
  tipo: "corte",
  descripcion: "Aprobar o rechazar (con motivo) el corte de caja pendiente de un día, como en Caja.",
  schema: schema({
    operacion: { type: "string", enum: ["aprobar", "rechazar"] },
    dia: { type: "string", description: "YYYY-MM-DD" },
    motivo: { type: "string", description: "Al rechazar, máximo 120 letras; al aprobar, vacío" },
  }),
  async proponer(ctx, input) {
    const i = obj(input);
    const aprobar = i?.operacion === "aprobar";
    if (!i || (!aprobar && i.operacion !== "rechazar") || !esDia(i.dia)) return falla("Dime el día del corte y si lo apruebo o lo rechazo.");
    const motivo = txt(i.motivo);
    if (!aprobar && (!motivo || motivo.length > 120)) return falla("Dime el motivo para rechazarlo (máximo 120 letras).");
    const { data: c } = leer(
      await ctx.db.from("cortes").select("id, cash, cash_tips, debit, credit, debit_tips, credit_tips, terminal_total, bebidas, estado, subido_at").eq("restaurant_id", ctx.tenant.restaurant.id).eq("day", i.dia).maybeSingle(),
    );
    if (!c) return falla(`No hay corte del ${diaCorto(i.dia)}.`);
    // Como la pantalla: solo los pendientes tienen Aprobar y Rechazar.
    if (c.estado !== "pendiente") return falla(`El corte del ${diaCorto(i.dia)} ya está ${c.estado}.`);
    const venta = daySale({ day: i.dia, cash: Number(c.cash), cash_tips: Number(c.cash_tips), debit: Number(c.debit), credit: Number(c.credit) });
    const dif = descuadre({ debit: Number(c.debit), credit: Number(c.credit), debit_tips: Number(c.debit_tips ?? 0), credit_tips: Number(c.credit_tips ?? 0), terminal_total: c.terminal_total == null ? null : Number(c.terminal_total) });
    return {
      ok: true,
      propuesta: {
        tipo: "corte",
        texto: `${encabezado(dueno(ctx))} ${aprobar ? "Aprobar" : "Rechazar"} el corte del ${diaCorto(i.dia)}`,
        // subido_at: el envío que muestra la tarjeta; si el jefe lo reenvía, cambia.
        datos: aprobar ? { corte_id: c.id, subido_at: c.subido_at, operacion: "aprobar" } : { corte_id: c.id, subido_at: c.subido_at, operacion: "rechazar", motivo },
        detalle: [
          `Venta: ${money(venta)}`,
          ...MONTOS.filter(([, k]) => c[k] != null).map(([e, k]) => `${e}: ${money(Number(c[k]))}`),
          ...(dif ? [descuadreTexto(dif)] : []),
          ...(aprobar ? [] : [`Motivo: ${motivo}`]),
        ],
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    const id = txt(d?.corte_id);
    if (!d || !id) return NOK;
    const aprobar = d.operacion === "aprobar";
    const motivo = txt(d.motivo);
    if (!aprobar && (d.operacion !== "rechazar" || !motivo || motivo.length > 120)) return NOK;
    // El Sí vale solo para lo que mostró la tarjeta: ni un corte reenviado ni uno ya revisado en Caja.
    const { data: c } = leer(await ctx.db.from("cortes").select("estado, subido_at").eq("restaurant_id", ctx.tenant.restaurant.id).eq("id", id).maybeSingle());
    if (c?.estado !== "pendiente" || c.subido_at !== d.subido_at) return { ok: false, mensaje: "El corte cambió desde que te lo mostré. Pídemelo de nuevo." };
    if (aprobar) return { ok: !(await sdb(ctx).rpc("aprobar_corte", { p_corte: id })).error };
    return { ok: !(await sdb(ctx).rpc("rechazar_corte", { p_corte: id, p_motivo: motivo })).error };
  },
};

const categorias = (ctx: Ctx) => {
  const c = ctx.tenant.restaurant.settings.gastos_categorias;
  return c?.length ? c : CATEGORIAS_OMISION; // igual que Caja
};
const montoOk = (v: unknown): v is number => finito(v) && v > 0 && montoValido(String(v));

export const GASTO: Accion = {
  tipo: "gasto",
  descripcion: "Anotar un gasto del dueño, como Caja → Anotar gasto: día (hoy o hasta 7 antes), categoría, concepto y monto.",
  schema: schema({ dia: { type: "string", description: "YYYY-MM-DD" }, categoria: { type: "string" }, concepto: { type: "string" }, monto: { type: "number" } }),
  async proponer(ctx, input) {
    const i = obj(input);
    const concepto = txt(i?.concepto);
    if (!i || !esDia(i.dia) || !concepto || !finito(i.monto)) return falla("Faltan datos: día, categoría, concepto y monto.");
    if (!diasPermitidos(ctx.hoy).includes(i.dia)) return falla("Solo puedo anotar gastos de hoy y de los 7 días anteriores.");
    if (!montoOk(i.monto)) return falla("El monto debe ser mayor que 0, con máximo 2 decimales.");
    if (concepto.length > 80) return falla("El concepto es muy largo (máximo 80 letras).");
    const lista = categorias(ctx);
    const n = normalizar(typeof i.categoria === "string" ? i.categoria : "");
    const exactas = lista.filter((c) => normalizar(c) === n);
    const cats = exactas.length ? exactas : n ? lista.filter((c) => normalizar(c).includes(n)) : [];
    if (cats.length !== 1) return falla("¿En qué categoría?", cats.length > 1 ? cats : lista);
    return {
      ok: true,
      propuesta: {
        tipo: "gasto",
        texto: `${encabezado(dueno(ctx))} Anotar un gasto de ${money(i.monto)} el ${diaCorto(i.dia)}`,
        datos: { day: i.dia, monto: i.monto, concepto, categoria: cats[0] },
        detalle: [`Categoría: ${cats[0]}`, `Concepto: ${concepto}`],
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    const [concepto, categoria] = [txt(d?.concepto), txt(d?.categoria)];
    if (!d || !esDia(d.day) || !diasPermitidos(ctx.hoy).includes(d.day) || !montoOk(d.monto) || !concepto || concepto.length > 80 || !categoria) return NOK;
    const fila = { restaurant_id: ctx.tenant.restaurant.id, day: d.day, monto: d.monto, concepto, categoria, origen: "dueno", foto: null };
    return cambio(await sdb(ctx).from("gastos").insert(fila).select("id"));
  },
};

const PUNTOS: Record<number, string> = { 1: "día completo", 0.5: "medio día", 0: "faltó" };
type FilaAsis = { staff_id: string; day: string; points: number };
const filaAsis = (r: unknown): r is FilaAsis => {
  const o = obj(r);
  return !!o && !!txt(o.staff_id) && esDia(o.day) && [0, 0.5, 1].includes(o.points as number);
};

export const ASISTENCIA: Accion = {
  tipo: "asistencia",
  descripcion:
    "Asistencia como Finanzas → Asistencia. poner: los puntos de una persona en un día (1 día completo, 0.5 medio día, 0 faltó). llenar: Llenar con el horario los días sin asistencia de la semana de ese día, hasta hoy.",
  schema: schema({
    operacion: { type: "string", enum: ["poner", "llenar"] },
    persona: { type: "string", description: "Al llenar, vacío" },
    dia: { type: "string", description: "YYYY-MM-DD; al llenar, cualquier día de esa semana" },
    puntos: { type: "number", description: "1, 0.5 o 0; al llenar, 0" },
  }),
  async proponer(ctx, input) {
    const i = obj(input);
    if (!i || !esDia(i.dia) || (i.operacion !== "poner" && i.operacion !== "llenar")) return falla("Dime el día y si pongo la asistencia de alguien o lleno con el horario.");
    const rid = ctx.tenant.restaurant.id;
    const hoy = hoyFinanzas(ctx);
    const enc = encabezado(dueno(ctx));

    if (i.operacion === "poner") {
      const puntos = i.puntos;
      if (typeof puntos !== "number" || !(puntos in PUNTOS)) return falla("Los puntos son 1 (día completo), 0.5 (medio día) o 0 (faltó).");
      if (i.dia > hoy) return falla("Ese día todavía no llega.");
      if (!txt(i.persona)) return falla("¿De quién es la asistencia?");
      const p = await uno(ctx, "persona", String(i.persona), "No encontré a nadie activo con ese nombre.");
      if (esFallo(p)) return p;
      const { data: fila } = leer(await ctx.db.from("attendance").select("points").eq("restaurant_id", rid).eq("staff_id", p.id).eq("day", i.dia).maybeSingle());
      // Como la pantalla: un día cerrado solo se cambia si ya tiene fila (una marca en día cerrado se paga).
      if (!fila && cerrado(ctx, i.dia)) return falla("Ese día está cerrado.");
      const antes = fila ? Number(fila.points) : null;
      if (antes === puntos) return falla(`${p.nombre} ya tiene ${PUNTOS[puntos]} ese día.`);
      return {
        ok: true,
        propuesta: {
          tipo: "asistencia",
          texto: `${enc} Asistencia de ${p.nombre} el ${diaCorto(i.dia)}: ${PUNTOS[puntos]}`,
          datos: { staff_id: p.id, day: i.dia, points: puntos },
          ...(antes !== null && { detalle: [`Antes: ${PUNTOS[antes] ?? antes}`] }),
        },
      };
    }

    const days = weekDays(lunes(i.dia));
    const countable = countableDays(days, (d) => cerrado(ctx, d), hoy);
    if (!countable.length) return falla("Esa semana todavía no tiene días para llenar.");
    const { data: staff } = leer(await ctx.db.from("staff").select("id, name").eq("restaurant_id", rid).eq("active", true));
    const { data: shifts } = leer(await ctx.db.from("shifts").select("staff_id, day").eq("restaurant_id", rid).in("day", days));
    const { data: att } = leer(await ctx.db.from("attendance").select("staff_id, day, source").eq("restaurant_id", rid).in("day", days));
    const attendance = att ?? [];
    const captured = new Set(attendance.filter((a) => a.source === "manual").map((a) => a.day));
    if (countable.every((d) => captured.has(d))) return falla("No hay días sin asistencia hasta hoy.");
    const todas = fillFromShifts({ activeIds: (staff ?? []).map((s) => s.id), shifts: shifts ?? [], attendance, countable });
    if (!todas.length) return falla("El horario no tiene turnos para esos días.");
    // Las que ya tienen fila (de marcas) no se tocan al guardar (ignoreDuplicates): no se cuentan en la tarjeta.
    const ya = new Set(attendance.map((a) => pointKey(a.staff_id, a.day)));
    const rows = todas.filter((r) => !ya.has(pointKey(r.staff_id, r.day)));
    if (!rows.length) return falla("Esos días ya tienen asistencia.");
    const nombre = new Map((staff ?? []).map((s) => [s.id, s.name]));
    const porDia = new Map<string, string[]>();
    for (const r of rows) porDia.set(r.day, [...(porDia.get(r.day) ?? []), nombre.get(r.staff_id) ?? "?"]);
    return {
      ok: true,
      propuesta: {
        tipo: "asistencia",
        texto: `${enc} Llenar con el horario ${plural(rows.length, "asistencia", "asistencias")} de la ${weekWhen(days)}`,
        datos: { rows },
        detalle: [...porDia].map(([d, l]) => `${diaCorto(d)}: ${l.join(", ")}`),
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    const t = sdb(ctx).from("attendance");
    const rid = ctx.tenant.restaurant.id;
    if (Array.isArray(d?.rows)) {
      if (!d.rows.length || !d.rows.every(filaAsis)) return NOK;
      const filas = d.rows.map((r) => ({ restaurant_id: rid, staff_id: r.staff_id, day: r.day, points: r.points, source: "manual" }));
      // Igual que "Llenar con el horario": lo que se capturó mientras tanto no se pisa.
      return cambio(await t.upsert(filas, { onConflict: "staff_id,day", ignoreDuplicates: true }).select("staff_id"));
    }
    if (!filaAsis(d)) return NOK;
    return cambio(await t.upsert({ restaurant_id: rid, staff_id: d.staff_id, day: d.day, points: d.points, source: "manual" }, { onConflict: "staff_id,day" }).select("staff_id"));
  },
};

/** Las filas de Pagar de la semana, con los mismos datos que carga Finanzas y el mismo cálculo (pagoSemana). */
async function semanaPagar(ctx: Ctx, week: string, hoy: string) {
  const { id: rid, settings } = ctx.tenant.restaurant;
  const days = weekDays(week);
  const [sales, staff, att, shifts, paid, adj, desc] = await Promise.all([
    ctx.db.from("sales_days").select("day, cash, cash_tips, debit, credit, credit_tips, debit_tips").eq("restaurant_id", rid).in("day", days),
    // Sin filtrar por activo: quien se dio de baja pero tiene asistencia o pago esa semana sigue saliendo.
    ctx.db.from("staff").select("id, name, area, weekly_salary, fixed_weekly, gets_tips, active, user_id, tip_offset").eq("restaurant_id", rid).order("name"),
    ctx.db.from("attendance").select("staff_id, day, points").eq("restaurant_id", rid).in("day", days),
    ctx.db.from("shifts").select("staff_id, day").eq("restaurant_id", rid).in("day", days),
    ctx.db.from("week_payments").select("staff_id, dias, puntos, nomina, propina, signed_at, propina_paid_at, propina_signed_at").eq("restaurant_id", rid).eq("week", week),
    ctx.db.from("attendance_adjust").select("staff_id, delta, tip_delta, total, tip_total").eq("restaurant_id", rid).eq("week", week),
    ctx.db.from("tip_deductions").select("amount").eq("restaurant_id", rid).eq("week", week),
  ]);
  const ventas = (leer(sales).data ?? []).map((s) => ({ day: s.day, cash: Number(s.cash), cash_tips: Number(s.cash_tips), debit: Number(s.debit), credit: Number(s.credit), credit_tips: Number(s.credit_tips ?? 0), debit_tips: Number(s.debit_tips ?? 0) }));
  const ajustes = leer(adj).data ?? [];
  const closed = (d: string) => cerrado(ctx, d);
  const s = pagoSemana({
    staff: (leer(staff).data ?? []).map((p) => ({ ...p, weekly_salary: Number(p.weekly_salary), fixed_weekly: p.fixed_weekly === null ? null : Number(p.fixed_weekly), tip_offset: Number(p.tip_offset) })),
    sales: ventas,
    points: Object.fromEntries((leer(att).data ?? []).map((a) => [pointKey(a.staff_id, a.day), Number(a.points)])),
    shifts: leer(shifts).data ?? [],
    paid: (leer(paid).data ?? []).map((p) => ({ ...p, dias: Number(p.dias), puntos: Number(p.puntos), nomina: Number(p.nomina), propina: Number(p.propina) })),
    ajuste: Object.fromEntries(ajustes.map((a) => [a.staff_id, Number(a.delta)])),
    tipAjuste: Object.fromEntries(ajustes.map((a) => [a.staff_id, Number(a.tip_delta)])),
    // Lo que el dueño dejó fijo en Asistencia: igual que en la pantalla.
    fijo: Object.fromEntries(ajustes.filter((a) => a.total != null).map((a) => [a.staff_id, Number(a.total)])),
    tipFijo: Object.fromEntries(ajustes.filter((a) => a.tip_total != null).map((a) => [a.staff_id, Number(a.tip_total)])),
    deductions: (leer(desc).data ?? []).map((d) => Number(d.amount)),
    days,
    today: hoy,
    closed,
    tipPct: settings.tip_pct,
    fee: cardFee(settings),
    rest: restFraction(settings),
  });
  // Como el aviso de Pagar: días abiertos hasta hoy sin venta = propina provisional.
  const sinVenta = countableDays(days, closed, hoy).filter((d) => !daySale(ventas.find((v) => v.day === d) ?? { day: d, cash: 0, cash_tips: 0, debit: 0, credit: 0 })).length;
  return { ...s, days, sinVenta };
}

/** Como las casillas de Pagar: la nómina, si no está pagada; la propina, con la nómina pagada (firmada o no), sin propina pagada y con su recibo sin firmar. */
const pagable = (r: PayRow, nomina: boolean) => (nomina ? !r.paid : !propinaBloqueada(r.paid) && !r.paid?.propina_paid_at);
/** Lo que se guarda de cada persona; la tarjeta y el Sí lo calculan igual. */
const pagoDe = (r: PayRow, nomina: boolean, s: { pool: number; totalPoints: number }, ahora: string): Record<string, unknown> =>
  nomina ? pagoNomina(r, s.pool, s.totalPoints, ahora) : { staff_id: r.person.id, ...pagoPropina(r, s.pool, s.totalPoints, ahora) };

const NOMINA = ["dias", "puntos", "nomina", "propina", "sueldo_semanal", "bolsa", "puntos_total"];
const PROPINA = ["propina", "bolsa", "puntos", "puntos_total"];
const conNumeros = (x: unknown, campos: string[]): x is Record<string, unknown> & { staff_id: string } => {
  const o = obj(x);
  return !!o && !!txt(o.staff_id) && campos.every((k) => finito(o[k]));
};

export const PAGO: Accion = {
  tipo: "pago",
  descripcion:
    "Pagar la nómina (el botón del domingo) o la propina (la del martes) de una semana, de todos o de una persona, con el mismo cálculo de Finanzas → Pagar.",
  schema: schema({
    que: { type: "string", enum: ["nomina", "propina"] },
    semana: { type: "string", description: "YYYY-MM-DD, cualquier día de la semana que se paga; la propina del martes es de la semana pasada" },
    persona: { type: "string", description: "Vacío = todos" },
  }),
  async proponer(ctx, input) {
    const i = obj(input);
    const nomina = i?.que === "nomina";
    if (!i || (!nomina && i.que !== "propina") || !esDia(i.semana)) return falla("Dime si pago la nómina o la propina, y de qué semana.");
    const hoy = hoyFinanzas(ctx);
    const week = lunes(i.semana);
    if (week > hoy) return falla("Esa semana todavía no empieza.");
    let quien: { id: string; nombre: string } | null = null;
    if (txt(i.persona)) {
      const p = await uno(ctx, "persona", String(i.persona), "No encontré a nadie activo con ese nombre.");
      if (esFallo(p)) return p;
      quien = p;
    }
    const s = await semanaPagar(ctx, week, hoy);
    const filas = s.rows.filter((r) => !quien || r.person.id === quien.id);
    const de = `${quien ? `de ${quien.nombre} ` : ""}de la ${weekWhen(s.days)}`;
    const ahora = new Date().toISOString();
    const enc = encabezado(dueno(ctx));

    if (nomina) {
      const pagar = filas.filter((r) => pagable(r, true));
      if (!pagar.length) return falla(filas.length ? `La nómina ${de} ya está pagada.` : `No hay nómina que pagar ${de}.`);
      const total = round2(pagar.reduce((a, r) => a + r.nomina, 0));
      return {
        ok: true,
        propuesta: {
          tipo: "pago",
          texto: `${enc} Pagar la nómina ${de}: ${money(total)}`,
          datos: { que: "nomina", week, pagos: pagar.map((r) => pagoDe(r, true, s, ahora)) },
          detalle: [...(hoy < s.days[6] ? ["Semana en curso: es lo ganado hasta hoy"] : []), ...pagar.map((r) => `${r.person.name}: ${money(r.nomina)}`), `Total: ${money(total)}`],
        },
      };
    }

    // Como la casilla de Propina: con la nómina pagada y el recibo de propina sin firmar.
    const pagar = filas.filter((r) => pagable(r, false));
    if (!pagar.length) return falla(filas.some((r) => !r.paid && r.propina > 0) ? `Primero hay que pagar la nómina ${de}.` : `No hay propina pendiente ${de}.`);
    const total = round2(pagar.reduce((a, r) => a + r.propinaHoy, 0));
    return {
      ok: true,
      propuesta: {
        tipo: "pago",
        texto: `${enc} Pagar la propina ${de}: ${money(total)}`,
        datos: { que: "propina", week, pagos: pagar.map((r) => pagoDe(r, false, s, ahora)) },
        detalle: [
          ...(s.sinVenta ? [`Propina provisional: falta la venta de ${plural(s.sinVenta, "día", "días")}`] : []),
          ...pagar.map((r) => `${r.person.name}: ${money(r.propinaHoy)}`),
          `Total: ${money(total)}`,
        ],
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    const week = txt(d?.week);
    const pagos = d?.pagos;
    if (!d || !week || parseWeek(week, "") !== week || !Array.isArray(pagos) || !pagos.length) return NOK;
    const nomina = d.que === "nomina";
    if (nomina ? !pagos.every((p) => conNumeros(p, NOMINA) && typeof p.pago_fijo === "boolean") : d.que !== "propina" || !pagos.every((p) => conNumeros(p, PROPINA))) return NOK;
    const rid = ctx.tenant.restaurant.id;
    const ahora = new Date().toISOString(); // la hora del Sí, como el toque en Pagar
    // El mismo cálculo de la tarjeta con los datos de ahora: si cambió un monto o alguien ya no se puede pagar, no se guarda nada.
    const s = await semanaPagar(ctx, week, hoyFinanzas(ctx));
    const campos = nomina ? [...NOMINA, "pago_fijo"] : PROPINA;
    const igual = pagos.every((p) => {
      const r = s.rows.find((x) => x.person.id === p.staff_id);
      const n = r && pagable(r, nomina) && pagoDe(r, nomina, s, ahora);
      return !!n && campos.every((k) => n[k] === p[k]) && !n.propina_paid_at === !p.propina_paid_at;
    });
    if (!igual) return { ok: false, mensaje: "Los montos cambiaron desde que te los mostré. Pídemelo de nuevo." };
    const t = () => sdb(ctx).from("week_payments");
    if (nomina) {
      const filas = pagos.map((p) => ({
        restaurant_id: rid, week, ...Object.fromEntries(["staff_id", "pago_fijo", ...NOMINA].map((k) => [k, p[k]])), propina_paid_at: p.propina_paid_at ? ahora : null,
      }));
      // Mismo guardado que Pagar: ignoreDuplicates no pisa lo que ya se pagó en otro lado.
      return cambio(await t().upsert(filas, { onConflict: "restaurant_id,week,staff_id", ignoreDuplicates: true }).select("staff_id"));
    }
    // Una por una: si falla alguien se sigue con los demás y se dice a quién revisar.
    const nombre = new Map(s.rows.map((r) => [r.person.id, r.person.name]));
    const fallaron: string[] = [];
    for (const p of pagos) {
      const patch = { ...Object.fromEntries(PROPINA.map((k) => [k, p[k]])), propina_paid_at: ahora };
      // Solo con la propina sin firmar y sin pagar: una tarjeta vieja no paga dos veces.
      const r = await t().update(patch).eq("restaurant_id", rid).eq("week", week).eq("staff_id", p.staff_id).is("propina_signed_at", null).is("propina_paid_at", null).select("staff_id");
      if (!cambio(r).ok) fallaron.push(nombre.get(p.staff_id) ?? "?");
    }
    if (!fallaron.length) return { ok: true };
    if (fallaron.length === pagos.length) return NOK;
    return { ok: false, mensaje: `Pagué la propina a ${pagos.length - fallaron.length} de ${pagos.length}; revisa en Finanzas a: ${fallaron.join(", ")}.` };
  },
};
