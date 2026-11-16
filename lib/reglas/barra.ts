export const stock = (bottles: number, points: number): number => Math.round((bottles + points) * 1e6) / 1e6;

// Con min = max ("siempre 4 botellas") tener el maximo no es estar bajo.
export const isLow = (s: number, min: number | null, max: number | null): boolean => min !== null && s <= min && !(max !== null && s >= max);

export function suggestedOrder(s: number, min: number | null, max: number | null, unitsPerPurchase = 1): number {
  if (!isLow(s, min, max) || max === null) return 0;
  return Math.max(0, Math.ceil((max - s) / unitsPerPurchase));
}
