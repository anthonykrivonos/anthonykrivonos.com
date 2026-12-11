/** A number, kept from going under one bound or over another. */
export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));
