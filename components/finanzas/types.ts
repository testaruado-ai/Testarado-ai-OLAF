export type Person = {
  id: string;
  name: string;
  apellido_paterno?: string | null; // 0054: solo para el nombre completo del recibo
  apellido_materno?: string | null;
  area: string | null;
  monthly_salary: number;
  fixed_weekly: number | null;
  gets_tips: boolean;
  active: boolean;
  user_id: string | null;
  tip_offset: number; // ± fijo a sus puntos de propina
};

/** Puntos por persona y dia: clave `${staffId}|${day}`. */
export type Points = Record<string, number>;
export const pointKey = (staffId: string, day: string) => `${staffId}|${day}`;

/** Lunes = 1 ... domingo = 7 (ISO), de una fecha YYYY-MM-DD. */
export const isoWeekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
