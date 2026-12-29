import type {
  CalculationNoticeDetail,
  CorporateAction,
  EnrichedTrade,
  MergerTreatment,
} from '../types.js';

/**
 * An open question about a lot's cost or acquisition date. It becomes a notice
 * only when a result of the tax year uses the lot.
 */
export interface LotFinding {
  code:
    | 'merger-unclassified'
    | 'merger-value-missing'
    | 'merger-neutral-repeated'
    | 'split-ratio-invalid'
    | 'carry-in-date-conflict';
  /** Shared by all lots one finding touches, so it is counted once. */
  detail: CalculationNoticeDetail;
}

/** A single FIFO lot in the buy queue */
export interface FifoLot {
  quantity: number;
  costPerSharePln: number;
  commissionPerSharePln: number;
  /** The buy that created this lot had no NBP rate; its cost was counted as 0. */
  rateUnavailable?: boolean | undefined;
  /** Lot comes from a carry-in position with no known acquisition cost. */
  costMissing?: boolean | undefined;
  /**
   * Buy date, or the carry-in placement date. Kept through splits and mergers,
   * except taxable ones, which create new shares.
   */
  acquiredAt?: Date | undefined;
  /**
   * Carry-in lot that is the holding _after_ the transfers up to this time
   * (ms): those transfers cannot draw from it. Kept through splits.
   */
  protectedUntil?: number | undefined;
  /** The shares came from a merger (art. 24 ust. 8db pkt 1 updof). */
  fromMerger?: boolean | undefined;
  /** The imported buy behind this lot; absent for carry-ins. */
  buy?: EnrichedTrade | undefined;
  findings?: readonly LotFinding[] | undefined;
}

/** Result of applying a merger to lots */
export interface MergerResult {
  /** One lot per input lot, in the same order. */
  newLots: FifoLot[];
  cashProceeds: number;
  /** Cost deducted from the cash (partial sale); 0 when a treatment is set. */
  cashCostPln: number;
  cashCurrency: string;
  /**
   * `taxable` only: excess of the new shares' value over the cost of the old
   * ones, never negative (art. 24 ust. 5 pkt 7a updof).
   */
  gainPln: number;
  /** At least one input lot had no NBP rate (its cost was counted as 0). */
  costRateUnavailable: boolean;
  /** Any consumed lot had no known acquisition cost. */
  costMissing?: boolean | undefined;
}

/**
 * New shares per old share; undefined when the stored ratio cannot be used
 * (older app versions saved 0 for a cleared field).
 */
export function splitRatio(
  action: Pick<CorporateAction, 'numerator' | 'denominator'>,
): number | undefined {
  const { numerator, denominator } = action;
  const ratio = numerator / denominator;
  return numerator > 0 && ratio > 0 && Number.isFinite(ratio)
    ? ratio
    : undefined;
}

/**
 * Apply a stock split to all lots for a symbol. Returns a new array — does not
 * mutate the input.
 *
 * - Forward split (e.g. 10:1): numerator=10, denominator=1 → factor=10
 * - Reverse split (e.g. 1:3): numerator=1, denominator=3 → factor=1/3
 */
export function applyStockSplit(args: {
  lots: FifoLot[];
  numerator: number;
  denominator: number;
}): FifoLot[] {
  if (args.denominator === 0) {
    throw new Error('Stock split denominator cannot be zero');
  }

  const factor = args.numerator / args.denominator;

  if (factor === 0) {
    throw new Error('Stock split factor cannot be zero');
  }

  if (factor === 1) {
    return args.lots.map((lot) => ({ ...lot }));
  }

  return args.lots.map((lot) => ({
    ...lot,
    quantity: lot.quantity * factor,
    costPerSharePln: lot.costPerSharePln / factor,
    commissionPerSharePln: lot.commissionPerSharePln / factor,
  }));
}

/**
 * Insert lots into a queue by acquisition date, after the ones acquired no
 * later (FIFO, art. 24 ust. 10 updof). A lot without a date is the oldest.
 */
export function insertLots(args: {
  queue: FifoLot[];
  lots: readonly FifoLot[];
}): void {
  const time = (lot: FifoLot) =>
    lot.acquiredAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  for (const lot of args.lots) {
    const at = args.queue.findIndex((other) => time(other) > time(lot));
    if (at < 0) args.queue.push(lot);
    else args.queue.splice(at, 0, lot);
  }
}

/**
 * Apply a merger to the lots of one account. Every old lot becomes one new lot,
 * so FIFO still sees the separate costs.
 *
 * - `neutral` (art. 24 ust. 8 updof, only under ust. 8da and 8db): no income from
 *   the exchange, cost and acquisition date are kept. Cash is income from
 *   participation in profits without any cost (art. 24 ust. 5 pkt 6, art. 30a
 *   ust. 6), so no cost is allocated to it.
 * - `taxable`: the excess of the new shares' value over the cost of the old ones
 *   is income of the same kind (art. 24 ust. 5 pkt 7a). That value is the cost
 *   of the new shares (art. 22 ust. 1ga), which are dated at the merger.
 *   Without a value nothing can be computed: the old cost is kept and the
 *   caller reports it.
 * - No treatment: the cash is a partial sale, with the cost split between cash
 *   and shares by value. The caller marks the result as a draft.
 *
 * Without new shares it is a cash buyout, an ordinary sale: the whole cost goes
 * to the cash whatever the treatment.
 */
export function applyMerger(args: {
  lots: FifoLot[];
  conversionRatio: number;
  cashPerShare: number;
  cashCurrency: string;
  /** NBP rate of `cashCurrency`; also converts `newSharesValue`. */
  cashExchangeRate: number;
  /** FMV of new shares received (total, in original currency) */
  newSharesValue?: number | undefined;
  treatment?: MergerTreatment | undefined;
  /** Acquisition date of the new shares of a `taxable` merger. */
  mergedAt?: Date | undefined;
}): MergerResult {
  const { lots, conversionRatio } = args;
  const costOf = (lot: FifoLot) =>
    lot.quantity * (lot.costPerSharePln + lot.commissionPerSharePln);
  const totalOldQty = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const totalCostPln = lots.reduce((sum, lot) => sum + costOf(lot), 0);
  const cashProceeds = totalOldQty * args.cashPerShare;
  const newSharesValue = Math.max(args.newSharesValue ?? 0, 0);
  const base = {
    cashProceeds,
    cashCurrency: args.cashCurrency,
    gainPln: 0,
    costRateUnavailable: lots.some((lot) => lot.rateUnavailable),
    ...(lots.some((lot) => lot.costMissing) ? { costMissing: true } : {}),
  };

  const totalNewQty = totalOldQty * conversionRatio;
  if (totalNewQty === 0) {
    return { ...base, newLots: [], cashCostPln: totalCostPln };
  }

  if (args.treatment === 'taxable' && newSharesValue > 0) {
    const valuePln = newSharesValue * args.cashExchangeRate;
    return {
      ...base,
      newLots: lots.map((lot) => ({
        quantity: lot.quantity * conversionRatio,
        costPerSharePln: valuePln / totalNewQty,
        commissionPerSharePln: 0,
        fromMerger: true,
        rateUnavailable: !(args.cashExchangeRate > 0),
        ...(args.mergedAt ? { acquiredAt: args.mergedAt } : {}),
      })),
      cashCostPln: 0,
      gainPln: Math.max(valuePln - totalCostPln, 0),
    };
  }

  // cashFraction = cashProceeds / (cashProceeds + newSharesValue). Without a
  // value for the new shares the whole cost goes to the cash.
  const cashFraction =
    args.treatment || cashProceeds === 0
      ? 0
      : cashProceeds / (cashProceeds + newSharesValue);

  return {
    ...base,
    newLots: lots.map((lot) => ({
      quantity: lot.quantity * conversionRatio,
      costPerSharePln:
        (costOf(lot) * (1 - cashFraction)) / (lot.quantity * conversionRatio),
      commissionPerSharePln: 0,
      fromMerger: true,
      rateUnavailable: lot.rateUnavailable ?? false,
      ...(lot.costMissing ? { costMissing: true } : {}),
      ...(lot.acquiredAt ? { acquiredAt: lot.acquiredAt } : {}),
      ...(lot.buy ? { buy: lot.buy } : {}),
      ...(lot.findings ? { findings: lot.findings } : {}),
    })),
    cashCostPln: totalCostPln * cashFraction,
  };
}
