/** Conciliacion de un cambio en vivo con el estado local: gana el que tenga `updated_at` mayor o igual. */
export function mergeItem<T extends { updated_at: string }>(local: T, incoming: T): T {
  return Date.parse(incoming.updated_at) >= Date.parse(local.updated_at) ? incoming : local;
}
