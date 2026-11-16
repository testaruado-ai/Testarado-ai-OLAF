// Redondeo a centavos, mitad hacia afuera de cero; el epsilon absorbe ruido de coma flotante.
export const round2 = (x: number): number =>
  (Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;
