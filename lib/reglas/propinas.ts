import { round2 } from "./dinero";

/** Bolsa de propina como la saca Andrés: al ingreso total (venta y propinas) se le quita la comisión de la terminal y de lo que queda se toma el porcentaje. */
export const tipPool = (ingreso: number, tipPct: number, fee = 0): number => round2(round2(ingreso * (1 - fee)) * tipPct); // dos pasos, a centavos: así cuadra con la cuenta que se muestra

/** Comisión de la terminal, de Ajustes; 2.49 % (la de Olaf) si no se ha escrito otra. */
export const cardFee = (s: { card_fee_pct?: number }): number => s.card_fee_pct ?? 0.0249;

/** Bolsa neta: la bolsa menos los descuentos de la semana; nunca baja de 0. */
export const netPool = (gross: number, deductions: number[]): number => Math.max(0, round2(gross - deductions.reduce((a, b) => a + b, 0)));

/** Reparte la bolsa en centavos, con puntos en centesimas; los que sobran van a quien tenga mayor residuo, asi la suma da exacto la bolsa. */
export function tipShares(pool: number, people: { id: string; points: number }[]) {
  const pts = people.map((p) => Math.round(p.points * 100)); // centesimas de punto: enteros exactos
  const total = pts.reduce((a, b) => a + b, 0);
  const cents = Math.round(pool * 100);
  const cut = pts.map((n) => (total === 0 ? 0 : Math.floor((cents * n) / total)));
  const rest = pts.map((n) => (total === 0 ? 0 : (cents * n) % total));
  let left = total === 0 ? 0 : cents - cut.reduce((a, b) => a + b, 0);
  for (const i of rest.map((_, i) => i).sort((a, b) => rest[b] - rest[a] || a - b)) {
    if (left <= 0) break;
    cut[i]++;
    left--;
  }
  return {
    pointValue: total === 0 ? 0 : round2(pool / (total / 100)),
    shares: people.map((p, i) => ({ id: p.id, amount: cut[i] / 100 })),
  };
}
