/**
 * Drop binary noise before rounding. A double holds 15 significant decimal
 * digits, so rounding to 15 restores a half grosz that a multiplication left
 * just below the half (10,001.90 x 3.95 = 39,507.505); ten decimals remove what
 * a subtraction leaves near zero.
 */
function clean(amount: number): number {
  return +(+amount.toPrecision(15)).toFixed(10);
}

/**
 * Round to full PLN, half up (art. 63 § 1 OP): under 50 gr is dropped, 50 gr
 * and over is rounded up. Amounts are non-negative.
 */
export function roundToFullPln(args: { amount: number }): number {
  return Math.round(clean(args.amount));
}

/**
 * Round up to full grosz (art. 63 § 1a OP — art. 30a ust. 1 pkt 1–3 (interest)
 * only)
 */
export function roundToGroszUp(args: { amount: number }): number {
  return Math.ceil(clean(args.amount * 100)) / 100;
}

/**
 * Round down to full grosz. Used for caps that must never be exceeded (e.g. the
 * 50% loss carry-forward limit, art. 9 ust. 3 updof).
 */
export function floorToGrosz(args: { amount: number }): number {
  return Math.floor(clean(args.amount * 100)) / 100;
}

/** Round to nearest grosz for form amounts stored with zł/gr precision. */
export function roundToGrosz(args: { amount: number }): number {
  return Math.round(clean(args.amount * 100)) / 100;
}
