import { round2 } from "./dinero";

export const tipPool = (weekSale: number, tipPct: number): number => round2(weekSale * tipPct);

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
