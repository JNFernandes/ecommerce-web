/** Clamps `value` into `[min, max]`, falling back to `min` for anything that is not a number. */
export function clampQuantity(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}
