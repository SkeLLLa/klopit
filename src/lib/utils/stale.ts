import type { CalculationOptions } from '../../core/types.js';

/**
 * Whether the stored result no longer describes the session: its data changed
 * later, or an app version without calculation options produced it. That can
 * happen after the v18 upgrade too, from a tab that still runs the old version,
 * and such a result follows the old rules.
 */
export function isSessionStale(args: {
  calculatedAt: Date | undefined;
  dataUpdatedAt: Date | undefined;
  /** The stored result, once it is loaded. */
  summary?: { options?: CalculationOptions | undefined } | undefined;
}): boolean {
  if (!args.calculatedAt) return false;
  if (args.summary && !args.summary.options) return true;
  if (!args.dataUpdatedAt) return false;
  return args.dataUpdatedAt.getTime() > args.calculatedAt.getTime();
}
