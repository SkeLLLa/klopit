import type { CalculationOptions } from '../../core/types.js';

/** Fingerprint when no session for the year before exists. */
export const NO_PREVIOUS_YEAR = '[]';

/**
 * Whether the stored result no longer describes the session: its data changed
 * later, what it used from the sessions for the year before is different now,
 * or an app version without calculation options produced it. That can happen
 * after the v18 upgrade too, from a tab that still runs the old version, and
 * such a result follows the old rules.
 */
export function isSessionStale(args: {
  calculatedAt: Date | undefined;
  dataUpdatedAt: Date | undefined;
  /** The stored result, once it is loaded. */
  summary?:
    | {
        options?: CalculationOptions | undefined;
        previousYear?: string | undefined;
      }
    | undefined;
  /** `previousYearFingerprint` of the database now; absent = not compared. */
  previousYear?: string | undefined;
}): boolean {
  if (!args.calculatedAt) return false;
  if (args.summary && !args.summary.options) return true;
  if (
    args.summary &&
    args.previousYear !== undefined &&
    args.previousYear !== (args.summary.previousYear ?? NO_PREVIOUS_YEAR)
  ) {
    return true;
  }
  if (!args.dataUpdatedAt) return false;
  return args.dataUpdatedAt.getTime() > args.calculatedAt.getTime();
}
