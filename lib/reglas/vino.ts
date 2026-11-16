import { round2 } from "./dinero";

export const formulaPrice = (cost: number): number => cost * (cost < 800 ? 3 : 2.5) * 1.16;

// Se redondea a centavos antes del ceil: 625*3*1.16 = 2175.0000000000005 debe dar 2175.
export const bottlePrice = (cost: number, step = 5): number =>
  Math.ceil(round2(formulaPrice(cost)) / step) * step;

export const priceMismatch = (cost: number, override: number | null, step = 5): boolean =>
  override !== null && override !== bottlePrice(cost, step);
