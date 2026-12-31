export const LAYERS_COUNT = 8;

/** Fração rolada da cena -> -1: abertura. 0 a 7: camada em destaque. 8: burger fechado. */
export function stepAt(progress: number) {
  if (progress < 0.06) return -1;
  if (progress > 0.86) return LAYERS_COUNT;
  return Math.max(0, Math.min(LAYERS_COUNT - 1, Math.floor(((progress - 0.08) / 0.76) * LAYERS_COUNT)));
}
