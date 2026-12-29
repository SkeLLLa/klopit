import type { LossDeductionMethod, PriorYearLoss } from '../types.js';
import { floorToGrosz, roundToGrosz } from './rounding.js';

/**
 * Maximum number of tax years a loss can be carried forward (art. 9 ust. 3
 * updof).
 */
export const LOSS_CARRY_FORWARD_YEARS = 5;

/** Maximum share of the original loss that can be deducted in any single year. */
export const LOSS_PER_YEAR_CAP = 0.5;

/**
 * Most that the one-off deduction of a loss can take (art. 9 ust. 3 pkt 2
 * updof). The limit is per loss year: MF loss page
 * (https://podatki.gov.pl/ulgi-i-odliczenia/odliczenie-straty-pit), KIS 715021.
 */
export const ONE_OFF_LOSS_CAP_PLN = 5_000_000;

/**
 * First loss year that can be deducted one-off (art. 38 ust. 1 of the act in
 * Dz.U. 2018 poz. 2244).
 */
export const ONE_OFF_FIRST_LOSS_YEAR = 2019;

/** Reason a `PriorYearLoss` entry was skipped or limited during deduction. */
export type LossWarningCode = 'expired' | 'fully-deducted';

export interface LossWarning {
  code: LossWarningCode;
  year: number;
  /** Loss amount that could no longer be used (PLN). */
  amountPln: number;
}

export interface LossDeductionEntry {
  /** Year in which the original loss was incurred. */
  year: number;
  /** Original loss amount (PLN). */
  totalLossPln: number;
  /** Already-deducted amount before this calculation (PLN). */
  previouslyDeductedPln: number;
  /**
   * Method that set `capPln`. `half` also when a one-off election was refused.
   * Absent on results stored before the method existed.
   */
  method?: LossDeductionMethod | undefined;
  /**
   * Maximum that could be deducted this year given the limit of `method` and
   * the residual remaining after previous deductions.
   */
  capPln: number;
  /** Amount actually deducted this year (PLN). */
  deductedPln: number;
}

export interface ApplyLossCarryForwardArgs {
  /** Current-year capital gain to offset (PLN). Must be ≥ 0. */
  gainPln: number;
  /** All prior-year losses on file (any year). */
  priorLosses: PriorYearLoss[];
  /** The tax year in which the gain was realized. */
  currentYear: number;
}

export interface ApplyLossCarryForwardResult {
  /** Total deduction applied to `gainPln` (PLN). Always ≤ gainPln. */
  deductedPln: number;
  /** Per-loss-year breakdown, ordered oldest first. */
  perYear: LossDeductionEntry[];
  /**
   * Updated `priorLosses` with `alreadyDeductedPln` advanced for entries
   * deducted this year, and `oneOffUsed` set where the deduction needed the
   * one-off method (more than 50% of the loss). Same length and order as the
   * input. Expired entries are returned unchanged.
   */
  updatedLosses: PriorYearLoss[];
  /** Non-fatal notes (expired losses, exhausted residuals, etc.). */
  warnings: LossWarning[];
}

/**
 * The method that applies to a loss: a one-off election is refused, and the 50%
 * rule applies, for losses from before 2019 and once the one-off deduction was
 * used.
 */
function resolveMethod(args: { loss: PriorYearLoss }): LossDeductionMethod {
  const { loss } = args;
  return loss.method === 'one-off' &&
    loss.oneOffUsed !== true &&
    loss.year >= ONE_OFF_FIRST_LOSS_YEAR
    ? 'one-off'
    : 'half';
}

/**
 * Apply prior-year losses against the current year's capital gain following
 * art. 9 ust. 3 updof, by the method chosen for each loss:
 *
 * - Pkt 1 (`half`, the default): in the next five years, "z tym że kwota
 *   obniżenia w którymkolwiek z tych lat nie może przekroczyć 50% wysokości tej
 *   straty".
 * - Pkt 2 (`one-off`): "jednorazowo [...] o kwotę nieprzekraczającą 5 000 000
 *   zł"; the rest follows the 50% rule in the remaining years. It may take what
 *   is left after earlier 50% deductions (MF loss page).
 *
 * Rules:
 *
 * 1. A loss from year Y is deductible only in years Y+1 through Y+5.
 * 2. In any single year, at most 50% of the original loss may be deducted, or up
 *    to PLN 5,000,000 with the one-off method.
 * 3. The residual after prior deductions further constrains the cap.
 * 4. Older losses are applied first (FIFO across years), so soon-to-expire
 *    capacity is consumed before newer losses.
 */
export function applyLossCarryForward(
  args: ApplyLossCarryForwardArgs,
): ApplyLossCarryForwardResult {
  const { gainPln, currentYear } = args;

  // Stable order: oldest losses first, but keep input order for output mapping.
  const inputOrder = args.priorLosses.map((loss, index) => ({ loss, index }));
  const sorted = inputOrder.toSorted((a, b) => a.loss.year - b.loss.year);

  const updated: PriorYearLoss[] = args.priorLosses.map((l) => ({ ...l }));
  const perYearByIndex = new Map<number, LossDeductionEntry>();
  const warnings: LossWarning[] = [];

  let remainingGain = Math.max(gainPln, 0);

  for (const { loss, index } of sorted) {
    const ageInYears = currentYear - loss.year;
    const expired = ageInYears > LOSS_CARRY_FORWARD_YEARS || ageInYears <= 0;

    const halfOfLoss = loss.totalLossPln * LOSS_PER_YEAR_CAP;
    const method = resolveMethod({ loss });
    const perYearCap = method === 'one-off' ? ONE_OFF_LOSS_CAP_PLN : halfOfLoss;
    const residual = Math.max(loss.totalLossPln - loss.alreadyDeductedPln, 0);
    // Floor to the grosz so the deduction never exceeds the limit.
    const cap = expired
      ? 0
      : floorToGrosz({ amount: Math.max(Math.min(perYearCap, residual), 0) });
    const deducted = Math.min(cap, remainingGain);

    perYearByIndex.set(index, {
      year: loss.year,
      totalLossPln: loss.totalLossPln,
      previouslyDeductedPln: loss.alreadyDeductedPln,
      method,
      capPln: cap,
      deductedPln: deducted,
    });

    if (expired && residual > 0) {
      warnings.push({
        code: 'expired',
        year: loss.year,
        amountPln: residual,
      });
    } else if (!expired && residual === 0) {
      warnings.push({
        code: 'fully-deducted',
        year: loss.year,
        amountPln: 0,
      });
    }

    if (deducted > 0) {
      updated[index] = {
        ...loss,
        alreadyDeductedPln: loss.alreadyDeductedPln + deducted,
        // Up to 50% is allowed by pkt 1 as well, so the election stays unused.
        ...(method === 'one-off' && deducted > halfOfLoss
          ? { oneOffUsed: true }
          : {}),
      };
      remainingGain -= deducted;
    }
  }

  // Emit perYear in oldest-first order.
  const perYear = sorted
    .map((s) => perYearByIndex.get(s.index))
    .filter((entry): entry is LossDeductionEntry => entry !== undefined);

  // Remove float noise from summing several loss years.
  const deductedPln = roundToGrosz({
    amount: perYear.reduce((sum, e) => sum + e.deductedPln, 0),
  });

  return {
    deductedPln,
    perYear,
    updatedLosses: updated,
    warnings,
  };
}
