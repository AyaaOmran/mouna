/** ROUND_HALF_UP to two decimal places (platform currency). */
export function roundMoneyHalfUp(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const scaled = value * 100;
  const sign = scaled < 0 ? -1 : 1;
  const abs = Math.abs(scaled);
  const whole = Math.floor(abs);
  const fraction = abs - whole;
  const roundedWhole =
    fraction > 0.5 ? whole + 1 : fraction < 0.5 ? whole : whole + 1;
  return (sign * roundedWhole) / 100;
}

export function moneyEquals(a: number, b: number): boolean {
  return roundMoneyHalfUp(a) === roundMoneyHalfUp(b);
}