import {
  TAX_RATE,
  type BoundarySales,
  type CalculationNotice,
  type CalculationNoticeDetail,
  type EnrichedCarryInPosition,
  type EnrichedCorporateAction,
  type EnrichedTrade,
  type EnrichedTransactionFee,
  type NoticeCode,
  type TaxPeriod,
  type TradeResult,
} from '../types.js';
import {
  actionTargets,
  assignAccounts,
  createSplitDeduper,
  decideJoins,
  type ComponentStats,
  createComponents,
  instrumentBase,
  instrumentGroup,
  instrumentNames,
  isTransfer,
  transferAccounts,
  UNASSIGNED_ACCOUNT,
  queueKey,
} from './accounts.js';
import {
  applyMerger,
  applyStockSplit,
  insertLots,
  splitRatio,
  type FifoLot,
  type LotFinding,
} from './corporate-actions.js';
import { incentiveExtraCost, isIncentiveBuy } from './incentive.js';
import { isInTaxPeriod } from './period.js';
import { isNearYearEnd, resolveSettlementDate } from './settlement.js';
import { shortfallWarnings, type ShortfallRequest } from './shortfall.js';
import { moveLots, transferDestKey, transferSourceKeys } from './transfers.js';

export { UNASSIGNED_ACCOUNT } from './accounts.js';

export interface CalculateCapitalGainsArgs {
  trades: EnrichedTrade[];
  corporateActions: EnrichedCorporateAction[];
  carryInPositions: EnrichedCarryInPosition[];
  taxPeriod: TaxPeriod;
  symbolCountryMap?: Map<string, string> | undefined;
  /** Receives non-fatal carry-in reconciliation warnings. */
  onWarning?: ((warning: CarryInWarning) => void) | undefined;
  /**
   * Answer for sales executed before the tax period whose `taxDate` falls in
   * it. Absent = not answered: they are counted and the form is a draft.
   */
  boundarySales?: BoundarySales | undefined;
  /**
   * Borrow fees of short positions (positive amounts), deducted when the short
   * is covered (art. 24 ust. 13-14 updof). Omit them to leave them out.
   */
  borrowFees?: readonly EnrichedTransactionFee[] | undefined;
  /** Receives one notice per code, with every affected row in `details`. */
  onNotice?: ((notice: CalculationNotice) => void) | undefined;
  /**
   * Receives merger income taxed at 19% outside section C. Without it
   * `mergerTreatment` is ignored, so that this income cannot be lost.
   */
  onFlatRateIncome?: ((income: FlatRateIncome) => void) | undefined;
}

/**
 * Merger income from participation in profits of legal persons, taxed without
 * costs or losses (art. 24 ust. 5 pkt 6 and 7a, art. 30a ust. 1 pkt 4 and ust.
 * 6 updof). `amountPln` = `amount` x `exchangeRate`.
 */
export interface FlatRateIncome {
  /**
   * `merger-cash`: cash paid on top of the new shares. `merger-gain`: value of
   * the new shares above the cost of the old ones, stated in PLN.
   */
  kind: 'merger-cash' | 'merger-gain';
  symbol: string;
  isin?: string | undefined;
  account?: string | undefined;
  date: Date;
  currency: string;
  amount: number;
  exchangeRate: number;
  amountPln: number;
  rateUnavailable: boolean;
  /** The old shares had no known cost, so the gain is overstated. */
  costBasisMissing?: boolean | undefined;
}

/** Notices this module raises. */
const NOTICE_SEVERITY = {
  'merger-unclassified': 'draft',
  'merger-value-missing': 'draft',
  'split-ratio-invalid': 'draft',
  'boundary-sales-undecided': 'draft',
  'carry-in-date-conflict': 'draft',
  'boundary-sales-excluded': 'info',
  'boundary-sales-counted': 'info',
  'settles-next-year': 'info',
  'settlement-estimated-year-end': 'info',
  'borrow-fee-unallocated': 'info',
  'merger-cash-mismatch': 'info',
  'merger-neutral-repeated': 'info',
} as const satisfies Partial<Record<NoticeCode, CalculationNotice['severity']>>;

type GainsNoticeCode = keyof typeof NOTICE_SEVERITY;

/** Affected rows per notice; a detail object shared by several lots counts once. */
type NoticeRows = Map<GainsNoticeCode, Set<CalculationNoticeDetail>>;

function addNotice(
  notices: NoticeRows,
  code: GainsNoticeCode,
  detail: CalculationNoticeDetail,
): void {
  const details = notices.get(code) ?? new Set<CalculationNoticeDetail>();
  details.add(detail);
  notices.set(code, details);
}

/** Non-fatal carry-in reconciliation findings. */
export type CarryInWarning =
  | {
      /** Imported trades explain part of the snapshot; only the rest is seeded. */
      kind: 'carry-in-overlap';
      symbol: string;
      isin?: string | undefined;
      year: number;
      carryInQuantity: number;
      coveredQuantity: number;
      account?: string | undefined;
    }
  | {
      /**
       * Imported history implies more shares at the end of `year` than the
       * snapshot; nothing is seeded.
       */
      kind: 'carry-in-inconsistent';
      symbol: string;
      isin?: string | undefined;
      year: number;
      carryInQuantity: number;
      impliedQuantity: number;
      account?: string | undefined;
    }
  | {
      /**
       * A row with a cost was only partly seeded; its cost was pro-rated per
       * share.
       */
      kind: 'carry-in-cost-prorated';
      symbol: string;
      isin?: string | undefined;
      year: number;
      carryInQuantity: number;
      seededQuantity: number;
      account?: string | undefined;
    }
  | {
      /**
       * Rows without an account were put into the `unassigned` account because
       * the session has several accounts. `overlap`: the instrument is also
       * held in an assigned account, so FIFO may be wrong (drafts the form).
       */
      kind: 'account-unassigned';
      symbol: string;
      isin?: string | undefined;
      overlap: boolean;
    }
  | {
      /**
       * Rows without an account were joined to `account`: the instrument ran
       * short otherwise and that account resolves it. Informational.
       */
      kind: 'account-assumed';
      symbol: string;
      isin?: string | undefined;
      account: string;
      rows: number;
    }
  | {
      /**
       * A sell exceeded the shares held in its account while another account
       * held the instrument: the shares were probably transferred. Nothing is
       * moved automatically; the missing shares have cost 0.
       */
      kind: 'transfer-suggested';
      instrument: string;
      isin?: string | undefined;
      fromAccount: string;
      toAccount: string;
      quantity: number;
      before: Date;
    }
  | {
      /**
       * A sell exceeded the shares held in its account and no other account
       * holds the instrument: a carry-in is missing. The missing shares have
       * cost 0.
       */
      kind: 'shortfall-add-carry-in';
      instrument: string;
      isin?: string | undefined;
      account: string;
      quantity: number;
      before: Date;
    }
  | {
      /**
       * A transfer moved fewer shares than entered: the source account held
       * `quantity` fewer at that date. Only what existed moved; the form is a
       * draft until the transfer or the missing history is fixed.
       */
      kind: 'transfer-shortfall';
      instrument: string;
      isin?: string | undefined;
      fromAccount: string;
      toAccount: string;
      quantity: number;
      before: Date;
    }
  | {
      /**
       * A transfer row is ignored: both accounts must be set and differ, and
       * the quantity must be positive.
       */
      kind: 'transfer-invalid';
      instrument: string;
      date: Date;
    }
  | {
      /**
       * A buy marked as closing a short has no opening short sale in the
       * imported history (e.g. the opening statement is not in this session).
       * The remainder is treated as a long lot and the form is a draft.
       */
      kind: 'short-cover-unmatched';
      instrument: string;
      isin?: string | undefined;
      account: string;
      quantity: number;
      before: Date;
    }
  | {
      /**
       * A short position opened in the tax year was still open at its end. Its
       * income is determined when the borrowed shares are returned or bought
       * back (art. 24 ust. 13 updof), so no result is recorded for it yet.
       */
      kind: 'short-position-open';
      instrument: string;
      isin?: string | undefined;
      account: string;
      quantity: number;
      openedAt: Date;
    }
  | {
      /**
       * A short position was open when its instrument merged in the tax year.
       * Its result is not calculated and the form is a draft.
       */
      kind: 'short-position-merger';
      instrument: string;
      isin?: string | undefined;
      account: string;
      quantity: number;
      date: Date;
    };

/** A transfer asked for more shares than its source account held. */
interface TransferShortfall {
  action: EnrichedCorporateAction;
  missing: number;
}

/**
 * An open short-position lot: the shares sold short by an opening sell (IBKR
 * `Code` O) and not yet bought back. The opening sale's proceeds are the
 * revenue of the short-sale income determined on the cover date (art. 24 ust.
 * 13–14 updof); the covering buy supplies its cost. Covers consume short lots
 * FIFO (art. 24 ust. 10 updof).
 */
interface ShortLot {
  quantity: number;
  /** Opening sale proceeds per share in PLN (opening-date NBP rate). */
  proceedsPerSharePln: number;
  /** Opening sale commission per share in PLN (opening-date NBP rate). */
  commissionPerSharePln: number;
  /** Opening sale gross proceeds per share in the trade currency. */
  proceedsPerShare: number;
  /** Opening sale commission per share in the trade currency. */
  commissionPerShare: number;
  price: number;
  currency: string;
  exchangeRate: number;
  /** Opening sale had no NBP rate; its proceeds were counted as 0. */
  rateUnavailable?: boolean | undefined;
  openedAt: Date;
  symbol: string;
  isin?: string | undefined;
  account?: string | undefined;
  /** Foreign tax on the opening sale per share, in the trade currency and PLN. */
  foreignTaxPerShare: number;
  foreignTaxPerSharePln: number;
  opening: EnrichedTrade;
  /** See `FifoLot.findings`. */
  findings?: readonly LotFinding[] | undefined;
}

/** Shares borrowed for one short lot (or the part of it one cover closes). */
interface BorrowSpan {
  opening: EnrichedTrade;
  /** Covering buy; absent while the short is open. */
  cover?: EnrichedTrade | undefined;
  /** A merger ended the short without a result. */
  endedAt?: Date | undefined;
  /** Shares before all splits, so that spans of one queue stay comparable. */
  quantity: number;
  /** Result of the cover; absent when it is not in the tax period. */
  result?: TradeResult | undefined;
}

interface UnmatchedShortCover {
  trade: EnrichedTrade;
  quantity: number;
}

interface OpenShortPosition {
  symbol: string;
  isin?: string | undefined;
  account?: string | undefined;
  quantity: number;
  openedAt: Date;
}

interface MergedShort {
  position: OpenShortPosition;
  date: Date;
}

function getOrCreateShortLots(
  shortQueues: Map<string, ShortLot[]>,
  key: string,
): ShortLot[] {
  let lots = shortQueues.get(key);
  if (!lots) {
    lots = [];
    shortQueues.set(key, lots);
  }
  return lots;
}

function cloneShortQueues(
  queues: Map<string, ShortLot[]>,
): Map<string, ShortLot[]> {
  return new Map(
    [...queues].map(([key, lots]) => [key, lots.map((lot) => ({ ...lot }))]),
  );
}

/** Snapshot of open short positions, aggregated per FIFO queue. */
function openShortPositions(
  queues: Map<string, ShortLot[]>,
): OpenShortPosition[] {
  const positions: OpenShortPosition[] = [];
  for (const lots of queues.values()) {
    if (lots.length === 0) continue;
    const first = lots[0];
    const quantity = lots.reduce((sum, lot) => sum + lot.quantity, 0);
    const openedAt = lots.reduce(
      (earliest, lot) => (lot.openedAt < earliest ? lot.openedAt : earliest),
      first.openedAt,
    );
    positions.push({
      symbol: first.symbol,
      isin: first.isin,
      account: first.account,
      quantity,
      openedAt,
    });
  }
  return positions;
}

/** Apply a stock split to open short lots (same ratio as long lots). */
function applyShortSplit(args: {
  lots: ShortLot[];
  numerator: number;
  denominator: number;
}): ShortLot[] {
  if (args.denominator === 0) {
    throw new Error('Stock split denominator cannot be zero');
  }
  const factor = args.numerator / args.denominator;
  if (factor === 0) {
    throw new Error('Stock split factor cannot be zero');
  }
  if (factor === 1) return args.lots.map((lot) => ({ ...lot }));
  return args.lots.map((lot) => ({
    ...lot,
    quantity: lot.quantity * factor,
    proceedsPerSharePln: lot.proceedsPerSharePln / factor,
    commissionPerSharePln: lot.commissionPerSharePln / factor,
    proceedsPerShare: lot.proceedsPerShare / factor,
    commissionPerShare: lot.commissionPerShare / factor,
    price: lot.price / factor,
    foreignTaxPerShare: lot.foreignTaxPerShare / factor,
    foreignTaxPerSharePln: lot.foreignTaxPerSharePln / factor,
  }));
}

type TimelineEvent =
  | { kind: 'trade'; datetime: Date; trade: EnrichedTrade }
  | { kind: 'action'; datetime: Date; action: EnrichedCorporateAction }
  | {
      kind: 'carry-in';
      datetime: Date;
      key: string;
      quantity: number;
      costPerSharePln: number;
      costMissing: boolean;
      rateUnavailable: boolean;
      /** See `FifoLot.protectedUntil`. */
      protectedUntil?: number | undefined;
    };

/** Tie-break order on equal datetime: action, then carry-in, then trade. */
const KIND_ORDER: Record<TimelineEvent['kind'], number> = {
  'action': 0,
  'carry-in': 1,
  'trade': 2,
};

function lotKey(args: {
  account?: string | undefined;
  isin?: string | undefined;
  symbol: string;
  lotId?: string | undefined;
}): string {
  return queueKey(args.account ?? '', instrumentBase(args), args.lotId);
}

/** Warning payload field; omitted for sessions without accounts. */
function accountField(account: string | undefined): {
  account?: string | undefined;
} {
  return account ? { account } : {};
}

type IsinMapFor = (account: string) => Map<string, string>;

function isInPeriod(args: { datetime: Date; taxPeriod: TaxPeriod }): boolean {
  return isInTaxPeriod({ date: args.datetime, taxPeriod: args.taxPeriod });
}

function localDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

/** Tax date of a trade, for the results of that trade. */
function taxDateFields(
  trade: EnrichedTrade,
): Pick<TradeResult, 'taxDate' | 'taxDateEstimated'> {
  if (!trade.taxDate) return {};
  return {
    taxDate: trade.taxDate,
    ...(trade.taxDateEstimated ? { taxDateEstimated: true } : {}),
  };
}

/** What deciding on the year of a sale needs. */
interface DisposalContext {
  taxPeriod: TaxPeriod;
  boundarySales: BoundarySales | undefined;
  notices: NoticeRows;
}

/**
 * Whether a sale or short cover belongs to the tax period. Its tax date
 * decides: income arises when ownership passes (art. 17 ust. 1ab pkt 1 updof;
 * KIS 351.2024 put a sale of 29 December 2023 settled on 3 January 2024 in
 * 2024), for a short when the shares are returned (art. 24 ust. 13). Without a
 * tax date the execution time decides.
 *
 * A sale executed before the period with a tax date in it may already be in
 * last year's return, so `boundarySales` says whether to count it.
 */
function countsInPeriod(args: {
  context: DisposalContext;
  trade: EnrichedTrade;
  quantity: number;
  /** Gross proceeds of the disposal in `currency` and PLN. */
  amount: number;
  currency: string;
  amountPln: number;
}): boolean {
  const { trade, context } = args;
  const { taxPeriod, notices } = context;
  const { taxDate } = trade;
  const executedIn = isInPeriod({ datetime: trade.datetime, taxPeriod });
  if (!taxDate) return executedIn;
  const taxedIn = isInPeriod({ datetime: taxDate, taxPeriod });
  if (!executedIn && !taxedIn) return false;

  const detail: CalculationNoticeDetail = {
    symbol: trade.symbol,
    isin: trade.isin,
    ...accountField(trade.account),
    date: trade.datetime,
    taxDate,
    quantity: args.quantity,
    amount: args.amount,
    currency: args.currency,
    amountPln: args.amountPln,
  };
  if (
    trade.taxDateEstimated &&
    isNearYearEnd({ date: taxDate, currency: trade.currency })
  ) {
    addNotice(notices, 'settlement-estimated-year-end', detail);
  }
  if (!taxedIn) {
    addNotice(notices, 'settles-next-year', detail);
    return false;
  }
  if (executedIn) return true;

  if (context.boundarySales === 'previous-year') {
    addNotice(notices, 'boundary-sales-excluded', detail);
    return false;
  }
  addNotice(
    notices,
    context.boundarySales === 'this-year'
      ? 'boundary-sales-counted'
      : 'boundary-sales-undecided',
    detail,
  );
  return true;
}

function getOrCreateLots(
  lotQueues: Map<string, FifoLot[]>,
  key: string,
): FifoLot[] {
  let lots = lotQueues.get(key);
  if (!lots) {
    lots = [];
    lotQueues.set(key, lots);
  }
  return lots;
}

/** FIFO-based capital gains calculator (one queue per account). */
export function calculateCapitalGains(
  args: CalculateCapitalGainsArgs,
): TradeResult[] {
  const { corporateActions } = args;

  // Names an instrument goes by across brokers (symbol <-> ISIN), over all
  // accounts: used to place unstamped rows and to find transfer donors.
  const globalIsin = buildSymbolIsinMap({
    trades: args.trades,
    corporateActions,
  });
  for (const pos of args.carryInPositions) {
    const symbol = pos.symbol.toUpperCase();
    if (pos.isin && !globalIsin.has(symbol)) globalIsin.set(symbol, pos.isin);
  }

  // Components built once: the join decisions and the dry runs must agree on
  // which rows belong together.
  const componentOf = createComponents({
    trades: args.trades,
    carryInPositions: args.carryInPositions,
    corporateActions,
    symbolToIsin: globalIsin,
  });
  const assignArgs = {
    trades: args.trades,
    corporateActions,
    carryInPositions: args.carryInPositions,
    symbolToIsin: globalIsin,
    componentOf,
  };
  // Unstamped rows first stand apart; they join an account only if that
  // resolves a shortfall seen in this dry run.
  let assigned = assignAccounts(assignArgs);
  if (assigned.unstamped.size > 0) {
    const apart = assigned;
    // Rows bucketed by component once, so each dry run sees only its own.
    interface Bucket {
      trades: EnrichedTrade[];
      carryInPositions: EnrichedCarryInPosition[];
      corporateActions: EnrichedCorporateAction[];
    }
    const buckets = new Map<string, Bucket>();
    const bucketOf = (row: {
      isin?: string | undefined;
      symbol: string;
    }): Bucket => {
      const id = componentOf(row);
      let bucket = buckets.get(id);
      if (!bucket) {
        bucket = { trades: [], carryInPositions: [], corporateActions: [] };
        buckets.set(id, bucket);
      }
      return bucket;
    };
    for (const t of apart.trades) bucketOf(t).trades.push(t);
    for (const c of apart.carryInPositions) {
      bucketOf(c).carryInPositions.push(c);
    }
    for (const a of corporateActions) bucketOf(a).corporateActions.push(a);

    const apartStats = new Map<string, ComponentStats>();
    const dry = (
      anchor: string,
      joins: ReadonlyMap<string, string>,
    ): ComponentStats => {
      const component = apart.unstamped.get(anchor)?.component ?? anchor;
      if (joins.size === 0) {
        const known = apartStats.get(component);
        if (known) return known;
      }
      const bucket = buckets.get(component);
      if (!bucket) {
        throw new Error(
          `Dry run of component '${component}' (${anchor}) found no rows`,
        );
      }
      const remap = <
        R extends {
          account?: string | undefined;
          isin?: string | undefined;
          symbol: string;
        },
      >(
        row: R,
      ): R => {
        const account =
          row.account === UNASSIGNED_ACCOUNT
            ? joins.get(instrumentGroup(row, globalIsin))
            : undefined;
        return account ? { ...row, account } : row;
      };
      const trades = bucket.trades.map(remap);
      const carryInPositions = bucket.carryInPositions.map(remap);
      const stats = componentStats(
        runPass({
          ...args,
          onWarning: undefined,
          symbolToIsin: globalIsin,
          corporateActions: bucket.corporateActions,
          assigned: {
            trades,
            carryInPositions,
            accounts: [
              ...new Set([
                ...trades.map((t) => t.account ?? ''),
                ...carryInPositions.map((c) => c.account ?? ''),
                ...transferAccounts(bucket.corporateActions),
              ]),
            ].toSorted(),
          },
        }),
      );
      if (joins.size === 0) apartStats.set(component, stats);
      return stats;
    };
    assigned = assignAccounts({
      ...assignArgs,
      decisions: decideJoins(apart.unstamped, dry),
    });
  }
  for (const warning of assigned.warnings) args.onWarning?.(warning);

  for (const action of args.corporateActions) {
    if (action.type === 'transfer' && !isTransfer(action)) {
      args.onWarning?.({
        kind: 'transfer-invalid',
        instrument: action.symbol,
        date: action.datetime,
      });
    }
  }
  const pass = runPass({ ...args, assigned, symbolToIsin: globalIsin });
  // Only the final pass reports: the dry runs above collect the same rows.
  for (const income of pass.flatRateIncome) args.onFlatRateIncome?.(income);
  for (const [code, rows] of pass.notices) {
    const details = [...rows];
    args.onNotice?.({
      code,
      severity: NOTICE_SEVERITY[code],
      count: details.length,
      symbols: [...new Set(details.flatMap((d) => d.symbol ?? []))],
      details,
    });
  }
  for (const { action, missing } of pass.transferShortfalls) {
    args.onWarning?.({
      kind: 'transfer-shortfall',
      instrument: action.symbol,
      isin: action.isin,
      fromAccount: action.fromAccount ?? '',
      toAccount: action.toAccount ?? '',
      quantity: missing,
      before: action.datetime,
    });
  }
  for (const { trade, quantity } of pass.unmatchedShortCovers) {
    args.onWarning?.({
      kind: 'short-cover-unmatched',
      instrument: trade.symbol,
      isin: trade.isin,
      account: trade.account ?? '',
      quantity,
      before: trade.datetime,
    });
  }
  for (const { position, date } of pass.mergedShorts) {
    args.onWarning?.({
      kind: 'short-position-merger',
      instrument: position.symbol,
      isin: position.isin,
      account: position.account ?? '',
      quantity: position.quantity,
      date,
    });
  }
  for (const position of pass.openShorts) {
    args.onWarning?.({
      kind: 'short-position-open',
      instrument: position.symbol,
      isin: position.isin,
      account: position.account ?? '',
      quantity: position.quantity,
      openedAt: position.openedAt,
    });
  }
  const { all: warnings, visible } = shortfallWarnings({
    requests: pass.shortfalls,
    accounts: assigned.accounts,
    symbolToIsin: globalIsin,
    holdingsAtTimes: (times) =>
      simulateHoldings(
        pass.timeline,
        Infinity,
        pass.isinMapFor,
        assigned.accounts,
        times,
      ).snapshots,
  });
  for (const warning of visible) args.onWarning?.(warning);

  // A suggested transfer means the donor's own FIFO is unreliable too: the
  // shares may have left its oldest lots, so its later sells are drafts.
  for (const warning of warnings) {
    if (warning.kind !== 'transfer-suggested') continue;
    const names = instrumentNames(
      { symbol: warning.instrument, isin: warning.isin },
      globalIsin,
    );
    for (const [result, trade] of pass.sellOrigins) {
      if (
        trade.account === warning.fromAccount &&
        trade.datetime >= warning.before &&
        [...instrumentNames(trade, globalIsin)].some((name) => names.has(name))
      ) {
        result.costBasisMissing = true;
      }
    }
  }

  return pass.results;
}

/** Shortfall and in-period sells of a dry run (one component). */
function componentStats(pass: ReturnType<typeof runPass>): ComponentStats {
  const shortfallByAccount = new Map<string, number>();
  let shortfall = 0;
  for (const { trade, missing } of pass.shortfalls) {
    shortfall += missing;
    const account = trade.account ?? '';
    shortfallByAccount.set(
      account,
      (shortfallByAccount.get(account) ?? 0) + missing,
    );
  }
  // A transfer the source cannot cover is a shortfall of the source account.
  for (const { action, missing } of pass.transferShortfalls) {
    shortfall += missing;
    const account = action.fromAccount ?? '';
    shortfallByAccount.set(
      account,
      (shortfallByAccount.get(account) ?? 0) + missing,
    );
  }
  // Merger income is summed: joining rows only regroups it between accounts.
  const flatRate = pass.flatRateIncome.reduce((sum, r) => sum + r.amountPln, 0);
  const signature = [
    ...pass.results
      .filter((r) => r.type === 'sell')
      .map(
        (r) =>
          `${r.symbol}|${String(r.datetime.getTime())}|${String(r.quantity)}|${r.costPln.toFixed(6)}|${String(r.costBasisMissing ?? false)}`,
      ),
    `flat-rate|${flatRate.toFixed(6)}`,
  ]
    .toSorted()
    .join(';');
  return { shortfall, shortfallByAccount, signature };
}

function runPass(
  args: CalculateCapitalGainsArgs & {
    assigned: Pick<
      ReturnType<typeof assignAccounts>,
      'trades' | 'carryInPositions' | 'accounts'
    >;
    /** Over all accounts; matches borrow fees with their instrument. */
    symbolToIsin: Map<string, string>;
  },
): {
  results: TradeResult[];
  notices: NoticeRows;
  flatRateIncome: FlatRateIncome[];
  shortfalls: ShortfallRequest[];
  transferShortfalls: TransferShortfall[];
  unmatchedShortCovers: UnmatchedShortCover[];
  openShorts: OpenShortPosition[];
  mergedShorts: MergedShort[];
  timeline: TimelineEvent[];
  isinMapFor: IsinMapFor;
  sellOrigins: Map<TradeResult, EnrichedTrade>;
} {
  const { corporateActions, taxPeriod } = args;
  const { trades, carryInPositions, accounts } = args.assigned;
  const symbolCountryMap = args.symbolCountryMap ?? new Map<string, string>();
  const lotQueues = new Map<string, FifoLot[]>();
  const shortQueues = new Map<string, ShortLot[]>();
  const results: TradeResult[] = [];
  const sellOrigins = new Map<TradeResult, EnrichedTrade>();
  const unmatchedShortCovers: UnmatchedShortCover[] = [];
  const mergedShorts: MergedShort[] = [];
  const notices: NoticeRows = new Map();
  const flatRateIncome: FlatRateIncome[] = [];
  const disposal: DisposalContext = {
    taxPeriod,
    boundarySales: args.boundarySales,
    notices,
  };
  const borrowSpans: BorrowSpan[] = [];
  const shortUnits = new Map<string, number>();
  const dateConflicts: CarryInDateConflict[] = [];

  // Build unified timeline (carry-ins are added below, after reconciliation)
  const timeline: TimelineEvent[] = [
    ...trades.map((trade): TimelineEvent => ({
      kind: 'trade',
      datetime: trade.datetime,
      trade,
    })),
    ...corporateActions.map((action): TimelineEvent => ({
      kind: 'action',
      datetime: action.datetime,
      action,
    })),
  ];
  timeline.sort(compareEvents);

  // Symbol -> ISIN per account: a manual carry-in without an ISIN must not
  // join another account's ISIN queue.
  const isinMaps = new Map<string, Map<string, string>>();
  for (const account of accounts) {
    isinMaps.set(
      account,
      buildSymbolIsinMap({
        trades: trades.filter((t) => t.account === account),
        corporateActions: corporateActions.filter(
          (a) => !a.account || a.account === account,
        ),
      }),
    );
  }
  const isinMapFor: IsinMapFor = (account) =>
    isinMaps.get(account) ?? new Map<string, string>();

  // Carry-ins are lots like any other buy: seeded at their real acquisition
  // date so FIFO (art. 24 ust. 10 updof) orders them against imported buys.
  timeline.push(
    ...buildCarryInEvents({
      carryInPositions,
      isinMapFor,
      accounts,
      events: [...timeline],
      taxPeriod,
      onWarning: args.onWarning,
      onDateConflict: (conflict) => dateConflicts.push(conflict),
    }),
  );
  timeline.sort(compareEvents);

  const isNewSplit = createSplitDeduper();
  const taintedQueues = new Set<string>();
  // Queues a transfer left short: their sells are already explained.
  const transferShort = new Map<
    string,
    { account: string; missing: number }[]
  >();
  const shortfalls: ShortfallRequest[] = [];
  const transferShortfalls: TransferShortfall[] = [];
  // Short positions open at the end of the tax year, before any later event.
  const periodEndTime = new Date(
    taxPeriod.to.getFullYear(),
    taxPeriod.to.getMonth(),
    taxPeriod.to.getDate(),
    23,
    59,
    59,
    999,
  ).getTime();
  let openShortsAtPeriodEnd: Map<string, ShortLot[]> | undefined;

  for (const event of timeline) {
    if (
      openShortsAtPeriodEnd === undefined &&
      event.datetime.getTime() > periodEndTime
    ) {
      openShortsAtPeriodEnd = cloneShortQueues(shortQueues);
    }
    // Snapshots come sorted by year, so the first ones are due first.
    while (
      dateConflicts.length > 0 &&
      dateConflicts[0].until < event.datetime.getTime()
    ) {
      flagDateConflict({
        conflict: dateConflicts[0],
        lots: lotQueues.get(dateConflicts[0].key) ?? [],
        timeline,
      });
      dateConflicts.shift();
    }
    if (event.kind === 'carry-in') {
      getOrCreateLots(lotQueues, event.key).push({
        quantity: event.quantity,
        costPerSharePln: event.costPerSharePln,
        commissionPerSharePln: 0,
        rateUnavailable: event.rateUnavailable,
        ...(event.costMissing ? { costMissing: true } : {}),
        acquiredAt: event.datetime,
        ...(event.protectedUntil === undefined
          ? {}
          : { protectedUntil: event.protectedUntil }),
      });
    } else if (event.kind === 'action' && event.action.type === 'transfer') {
      processTransfer({
        action: event.action,
        at: event.datetime.getTime(),
        isinMapFor,
        taintedQueues,
        transferShort,
        lotQueues,
        transferShortfalls,
      });
    } else if (event.kind === 'action') {
      processAction({
        action: event.action,
        isinMapFor,
        accounts,
        isNewSplit,
        taintedQueues,
        lotQueues,
        shortQueues,
        mergedShorts,
        borrowSpans,
        shortUnits,
        results,
        taxPeriod,
        symbolCountryMap,
        notices,
        flatRateIncome,
        applyTreatments: args.onFlatRateIncome !== undefined,
      });
    } else {
      const before = results.length;
      processTrade({
        trade: event.trade,
        lotQueues,
        shortQueues,
        borrowSpans,
        shortUnits,
        results,
        disposal,
        symbolCountryMap,
        taintedQueues,
        transferShort,
        shortfalls,
        unmatchedShortCovers,
      });
      if (results.length > before && event.trade.type === 'sell') {
        sellOrigins.set(results[results.length - 1], event.trade);
      }
    }
  }
  openShortsAtPeriodEnd ??= cloneShortQueues(shortQueues);

  for (const [key, lots] of shortQueues) {
    for (const lot of lots) {
      borrowSpans.push({
        opening: lot.opening,
        quantity: lot.quantity / (shortUnits.get(key) ?? 1),
      });
    }
  }
  allocateBorrowFees({
    fees: args.borrowFees ?? [],
    spans: borrowSpans,
    symbolToIsin: args.symbolToIsin,
    taxPeriod,
    notices,
  });

  return {
    results,
    notices,
    flatRateIncome,
    // Covers taxed after the tax year cannot change its result.
    unmatchedShortCovers: unmatchedShortCovers.filter(
      ({ trade }) =>
        (trade.taxDate ?? trade.datetime).getTime() <= periodEndTime,
    ),
    mergedShorts,
    openShorts: openShortPositions(openShortsAtPeriodEnd),
    shortfalls,
    transferShortfalls,
    timeline,
    isinMapFor,
    sellOrigins,
  };
}

/** Account of a row; empty when it is not known. */
function knownAccount(account: string | undefined): string {
  return account === UNASSIGNED_ACCOUNT ? '' : (account ?? '');
}

function settlementDay(trade: EnrichedTrade): number {
  return localDay(resolveSettlementDate({ trade }).date);
}

/**
 * Add borrow fees to the cost of the shorts they were charged for: art. 24 ust.
 * 14 updof deducts the expenses that made the sold shares available. A fee
 * belongs to the shorts of its instrument (and account, if known) whose
 * borrowing period contains its date, by quantity. That period runs from the
 * settlement of the opening sale to the settlement of the cover, whichever date
 * basis the session uses. Income arises on the return of the shares (ust. 13),
 * so the fee counts with the cover; for a short still open it waits.
 */
function allocateBorrowFees(args: {
  fees: readonly EnrichedTransactionFee[];
  spans: readonly BorrowSpan[];
  symbolToIsin: Map<string, string>;
  taxPeriod: TaxPeriod;
  notices: NoticeRows;
}): void {
  if (args.fees.length === 0) return;
  const spans = args.spans.map((span) => ({
    ...span,
    instrument: instrumentGroup(span.opening, args.symbolToIsin),
    account: knownAccount(span.opening.account),
    from: settlementDay(span.opening),
    to: span.cover
      ? settlementDay(span.cover)
      : span.endedAt
        ? localDay(span.endedAt)
        : Number.POSITIVE_INFINITY,
  }));

  for (const fee of args.fees) {
    const day = localDay(fee.datetime);
    const instrument = instrumentGroup(fee, args.symbolToIsin);
    const account = knownAccount(fee.account);
    const borrowed = spans.filter(
      (span) =>
        span.instrument === instrument &&
        (!account || !span.account || span.account === account) &&
        span.from <= day &&
        day <= span.to,
    );
    const feePln = fee.amount * fee.exchangeRate;
    if (borrowed.length === 0) {
      if (isInPeriod({ datetime: fee.datetime, taxPeriod: args.taxPeriod })) {
        addNotice(args.notices, 'borrow-fee-unallocated', {
          symbol: fee.symbol,
          isin: fee.isin,
          ...accountField(fee.account),
          date: fee.datetime,
          amount: fee.amount,
          currency: fee.currency,
          amountPln: feePln,
        });
      }
      continue;
    }
    const total = borrowed.reduce((sum, span) => sum + span.quantity, 0);
    for (const { result, quantity } of borrowed) {
      if (!result) continue;
      result.costPln += (feePln * quantity) / total;
      result.gainLossPln = result.proceedsPln - result.costPln;
      result.taxPln = Math.max(result.gainLossPln, 0) * TAX_RATE;
      if (fee.rateUnavailable) {
        result.rateUnavailable = true;
        result.costRateUnavailable = true;
      }
    }
  }
}

/**
 * A dated carry-in row that was dropped because imported buys explain the
 * snapshot, although the row may describe other, older shares.
 */
interface CarryInDateConflict {
  key: string;
  /** End of the snapshot year (ms). */
  until: number;
  acquisitionDate: Date;
  finding: LotFinding;
}

/**
 * Mark the lots that replaced a dated carry-in row, unless one of them was
 * acquired on the row's date. Both the trade day and the settlement day count
 * as that date. FIFO needs the real acquisition order (art. 24 ust. 10 updof).
 */
function flagDateConflict(args: {
  conflict: CarryInDateConflict;
  /** The queue at the end of the snapshot year. */
  lots: FifoLot[];
  timeline: readonly TimelineEvent[];
}): void {
  const { conflict, lots } = args;
  const day = localDay(conflict.acquisitionDate);
  const boughtOnDay = (trade: EnrichedTrade) =>
    [
      trade.datetime,
      trade.taxDate ?? trade.datetime,
      resolveSettlementDate({ trade }).date,
    ].some((date) => localDay(date) === day);
  const explained =
    lots.some(
      (lot) =>
        (lot.acquiredAt && localDay(lot.acquiredAt) === day) ||
        (lot.buy && boughtOnDay(lot.buy)),
    ) ||
    args.timeline.some(
      (event) =>
        event.kind === 'trade' &&
        event.trade.type === 'buy' &&
        lotKey(event.trade) === conflict.key &&
        boughtOnDay(event.trade),
    );
  if (explained) return;
  for (const lot of lots) {
    if (lot.buy) lot.findings = [...(lot.findings ?? []), conflict.finding];
  }
}

/**
 * Sort by datetime; corporate actions, then carry-ins, then trades on the same
 * datetime. When two trades share a datetime, break ties by `lotId` so per-lot
 * output order is stable regardless of DB insertion / array order — the data
 * table is a stable sort by datetime, so this order flows through to display.
 */
function compareEvents(a: TimelineEvent, b: TimelineEvent): number {
  const timeDiff = a.datetime.getTime() - b.datetime.getTime();
  if (timeDiff !== 0) return timeDiff;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  // A transfer moves lots after the splits and mergers of the same moment.
  if (a.kind === 'action' && b.kind === 'action') {
    const aMoves = a.action.type === 'transfer';
    if (aMoves !== (b.action.type === 'transfer')) return aMoves ? 1 : -1;
  }
  if (a.kind === 'trade' && b.kind === 'trade') {
    const aLot = a.trade.lotId ?? '';
    const bLot = b.trade.lotId ?? '';
    if (aLot !== bLot) return aLot < bLot ? -1 : 1;
  }
  return 0;
}

function endOfYear(year: number): Date {
  return new Date(year, 11, 31, 23, 59, 59);
}

/**
 * FIFO key of a merger's target in `account`. Without a target ISIN the target
 * symbol is resolved through the account's symbol → ISIN map, so the new lots
 * land under the same key as the target's trades.
 */
function mergerTargetKey(
  action: EnrichedCorporateAction,
  account: string,
  symbolToIsin: Map<string, string>,
): string | undefined {
  if (action.targetIsin)
    return queueKey(account, action.targetIsin.toUpperCase());
  if (!action.targetSymbol) return undefined;
  const symbol = action.targetSymbol.toUpperCase();
  return queueKey(account, (symbolToIsin.get(symbol) ?? symbol).toUpperCase());
}

interface Shortfall {
  /** Datetime of the first sell that drives the key below zero. */
  datetime: Date;
  /** Shares missing right after that sell. */
  quantity: number;
}

/**
 * Replay `events` (sorted) up to and including `until`: trades, splits, mergers
 * and already-seeded carry-ins. Returns the holdings per lot key and, per key,
 * the first sell that would drive it below zero (imported sells of shares the
 * imported history does not explain).
 */
function simulateHoldings(
  events: TimelineEvent[],
  until: number,
  isinMapFor: IsinMapFor,
  accounts: readonly string[],
  /** Times (ms, ascending) at which to copy the holdings into `snapshots`. */
  checkpoints: readonly number[] = [],
): {
  holdings: Map<string, number>;
  shortfalls: Map<string, Shortfall>;
  snapshots: Map<number, Map<string, number>>;
} {
  const net = new Map<string, number>();
  const shortfalls = new Map<string, Shortfall>();
  const snapshots = new Map<number, Map<string, number>>();
  const isNewSplit = createSplitDeduper();
  // Carry-in shares that transfers up to `until` cannot draw from.
  const shielded = new Map<string, { quantity: number; until: number }[]>();
  const shieldedAt = (key: string, time: number) =>
    (shielded.get(key) ?? []).reduce(
      (sum, s) => (s.until >= time ? sum + s.quantity : sum),
      0,
    );
  let next = 0;
  const snapshotBefore = (time: number) => {
    while (next < checkpoints.length && checkpoints[next] < time) {
      snapshots.set(checkpoints[next], new Map(net));
      next++;
    }
  };
  for (const event of events) {
    snapshotBefore(event.datetime.getTime());
    if (event.datetime.getTime() > until) break;
    if (event.kind === 'carry-in') {
      net.set(event.key, (net.get(event.key) ?? 0) + event.quantity);
      if (event.protectedUntil !== undefined) {
        const list = shielded.get(event.key) ?? [];
        list.push({ quantity: event.quantity, until: event.protectedUntil });
        shielded.set(event.key, list);
      }
    } else if (event.kind === 'trade') {
      const key = lotKey(event.trade);
      const sign = event.trade.type === 'buy' ? 1 : -1;
      // FIFO: sells reach the (oldest) shielded carry-in shares first.
      let sold = event.trade.type === 'sell' ? event.trade.quantity : 0;
      for (const s of shielded.get(key) ?? []) {
        const used = Math.min(s.quantity, sold);
        s.quantity -= used;
        sold -= used;
      }
      const held = net.get(key) ?? 0;
      const qty = held + sign * event.trade.quantity;
      net.set(key, qty);
      // An opening short sale (IBKR Code O) legitimately makes the position
      // negative; a closing sell without enough shares still is a shortfall.
      const opensShort =
        event.trade.type === 'sell' &&
        (event.trade.positionEffect === 'open' ||
          (event.trade.positionEffect === 'close-open' && held > 1e-9));
      if (qty < -1e-9 && !shortfalls.has(key) && !opensShort) {
        shortfalls.set(key, { datetime: event.datetime, quantity: -qty });
      }
    } else if (isTransfer(event.action)) {
      const { action } = event;
      const sources = transferSourceKeys({
        keys: net.keys(),
        action,
        symbolToIsin: isinMapFor(action.fromAccount ?? ''),
      });
      let remaining = action.quantity ?? 0;
      const time = event.datetime.getTime();
      for (const key of sources) {
        const held = (net.get(key) ?? 0) - shieldedAt(key, time);
        if (held <= 0 || remaining <= 0) continue;
        const used = Math.min(held, remaining);
        net.set(key, (net.get(key) ?? 0) - used);
        remaining -= used;
      }
      const moved = (action.quantity ?? 0) - remaining;
      if (moved > 0) {
        const destKey = transferDestKey({
          action,
          symbolToIsin: isinMapFor(action.toAccount ?? ''),
        });
        net.set(destKey, (net.get(destKey) ?? 0) + moved);
      }
    } else if (event.action.type === 'transfer') {
      continue;
    } else {
      const { action } = event;
      for (const { account, key } of actionTargets(action, accounts)) {
        const qty = net.get(key);
        if (qty === undefined) continue;
        if (action.type === 'stock-split') {
          if (splitRatio(action) !== undefined && isNewSplit(key, action)) {
            net.set(key, (qty * action.numerator) / action.denominator);
            for (const s of shielded.get(key) ?? []) {
              s.quantity = (s.quantity * action.numerator) / action.denominator;
            }
          }
        } else {
          net.delete(key);
          shielded.delete(key);
          const targetKey = mergerTargetKey(
            action,
            account,
            isinMapFor(account),
          );
          const ratio = action.conversionRatio ?? 0;
          if (targetKey && ratio > 0) {
            net.set(targetKey, (net.get(targetKey) ?? 0) + qty * ratio);
          }
        }
      }
    }
  }
  snapshotBefore(Number.POSITIVE_INFINITY);
  return { holdings: net, shortfalls, snapshots };
}

/**
 * Symbol → ISIN map from trades and corporate actions (source and target
 * sides), used to key carry-ins that arrive without an ISIN and to resolve
 * merger targets. A corporate action's ISIN is not used for a symbol that also
 * has trades without an ISIN: those trades are keyed by symbol, and keying the
 * carry-in by ISIN would split the instrument across two FIFO queues.
 */
export function buildSymbolIsinMap(args: {
  trades: EnrichedTrade[];
  corporateActions: EnrichedCorporateAction[];
}): Map<string, string> {
  const map = new Map<string, string>();
  const symbolKeyedTrades = new Set<string>();
  for (const trade of args.trades) {
    const symbol = trade.symbol.toUpperCase();
    if (!trade.isin) symbolKeyedTrades.add(symbol);
    else if (!map.has(symbol)) map.set(symbol, trade.isin);
  }
  const add = (symbol: string | undefined, isin: string | undefined) => {
    if (!symbol || !isin) return;
    const key = symbol.toUpperCase();
    if (!map.has(key) && !symbolKeyedTrades.has(key)) map.set(key, isin);
  };
  for (const action of args.corporateActions) {
    add(action.symbol, action.isin);
    add(action.targetSymbol, action.targetIsin);
  }
  return map;
}

interface SnapshotRow {
  pos: EnrichedCarryInPosition;
  /** Placement on the timeline (acquisition date or derived). */
  datetime: Date;
  /** Quantity to seed, in end-of-`year` units. */
  seedQty: number;
}

/** Product of `key`'s split ratios effective in (`from`, `to`], each split once. */
function splitFactor(
  events: TimelineEvent[],
  key: string,
  from: number,
  to: number,
  accounts: readonly string[],
): number {
  let factor = 1;
  const isNewSplit = createSplitDeduper();
  for (const event of events) {
    const t = event.datetime.getTime();
    if (
      event.kind === 'action' &&
      event.action.type === 'stock-split' &&
      splitRatio(event.action) !== undefined &&
      t > from &&
      t <= to &&
      actionTargets(event.action, accounts).some((target) => target.key === key)
    ) {
      if (!isNewSplit(key, event.action)) continue;
      factor *= event.action.numerator / event.action.denominator;
    }
  }
  return factor;
}

/**
 * Turn carry-in positions into timeline events.
 *
 * A carry-in is a **snapshot**: the quantity of one instrument held at the end
 * of `year`. Multi-year imports bring one snapshot per year, and imported
 * trades may already explain part of it. Per lot key, snapshots are processed
 * from the earliest year:
 *
 * - The holding implied at the end of `year` by imported trades and previously
 *   seeded carry-ins is compared with the snapshot. The difference was held
 *   before every imported trade since the previous snapshot: it is modelled as
 *   one lot at the earliest row placement, priced like the oldest row. A
 *   snapshot below the implied holding, or one that still leaves an imported
 *   sell uncovered, is reported as inconsistent and seeds nothing.
 * - FIFO sells that lot before any later imported buy. The part imported sells
 *   consume is seeded at that placement; the part that survives to the end of
 *   `year` is the unexplained share of the snapshot. The rest of the snapshot
 *   is explained by imported buys (overlap warning): the latest-acquired rows
 *   are dropped first and the remaining rows are seeded at their placement.
 * - Key: falls back to the ISIN of a trade / corporate action with the same
 *   symbol (IBKR MTM rows, old DB rows and cross-file imports lack an ISIN).
 * - Date: `acquisitionDate`; otherwise just before the earliest imported trade
 *   after the previous snapshot (so FIFO consumes these older shares first),
 *   capped at the end of `year` and before the tax period.
 * - Units: `quantity` is as of the end of `year`, so splits between the placement
 *   date and the end of `year` are already reflected and the seeded quantity is
 *   pre-divided by them; later splits are applied by the timeline.
 */
function buildCarryInEvents(args: {
  carryInPositions: EnrichedCarryInPosition[];
  isinMapFor: IsinMapFor;
  accounts: readonly string[];
  /** Sorted trades and corporate actions. */
  events: TimelineEvent[];
  taxPeriod: TaxPeriod;
  onWarning?: ((warning: CarryInWarning) => void) | undefined;
  /** Receives dropped rows with an acquisition date, by snapshot year. */
  onDateConflict: (conflict: CarryInDateConflict) => void;
}): TimelineEvent[] {
  const { carryInPositions, events, taxPeriod, isinMapFor, accounts } = args;
  if (carryInPositions.length === 0) return [];

  const periodStart = taxPeriod.from.getTime();

  // key -> year -> rows
  const snapshots = new Map<string, Map<number, EnrichedCarryInPosition[]>>();
  for (const pos of carryInPositions) {
    if (!(pos.quantity > 0)) continue;
    const key = lotKey({
      account: pos.account,
      isin:
        pos.isin ?? isinMapFor(pos.account ?? '').get(pos.symbol.toUpperCase()),
      symbol: pos.symbol,
    });
    let byYear = snapshots.get(key);
    if (!byYear) {
      byYear = new Map();
      snapshots.set(key, byYear);
    }
    const rows = byYear.get(pos.year) ?? [];
    rows.push(pos);
    byYear.set(pos.year, rows);
  }

  const tradeTimesByKey = new Map<string, number[]>();
  for (const event of events) {
    if (event.kind !== 'trade') continue;
    const key = lotKey(event.trade);
    const times = tradeTimesByKey.get(key) ?? [];
    times.push(event.datetime.getTime());
    tradeTimesByKey.set(key, times);
  }

  const years = [
    ...new Set([...snapshots.values()].flatMap((m) => [...m.keys()])),
  ].toSorted((a, b) => a - b);
  const previousYear = new Map<string, number>();
  const seeded: TimelineEvent[] = [];
  const simulate = (until: number) =>
    simulateHoldings(
      [...events, ...seeded].toSorted(compareEvents),
      until,
      isinMapFor,
      accounts,
    );

  for (const year of years) {
    const yearEnd = endOfYear(year).getTime();

    // Place every snapshot row of this year.
    const placedByKey = new Map<string, SnapshotRow[]>();
    const historyStart = new Map<string, number>();
    // Keys a transfer leaves between their previous snapshot and this one:
    // the snapshot is the holding after it, so it keeps its shares.
    const transferredOut = new Map<string, number>();
    for (const [key, byYear] of snapshots) {
      const rows = byYear.get(year);
      if (!rows) continue;
      // Undated rows go just before the earliest imported trade after the
      // previous snapshot (oldest shares first), never past the snapshot or
      // into the tax period.
      const prevEnd = previousYear.has(key)
        ? endOfYear(previousYear.get(key) ?? year).getTime()
        : Number.NEGATIVE_INFINITY;
      previousYear.set(key, year);
      if (
        events.some((e) =>
          isTransferOutOf(e, key, prevEnd, yearEnd, isinMapFor),
        )
      ) {
        transferredOut.set(key, prevEnd);
      }
      const nextTrade = (tradeTimesByKey.get(key) ?? []).find(
        (t) => t > prevEnd,
      );
      const undatedTime = Math.min(
        nextTrade === undefined ? yearEnd : nextTrade - 1000,
        yearEnd,
        periodStart - 1000,
      );
      const placed = rows
        .map((pos) => ({
          pos,
          datetime: pos.acquisitionDate ?? new Date(undatedTime),
          seedQty: pos.quantity,
        }))
        .toSorted((a, b) => a.datetime.getTime() - b.datetime.getTime());
      placedByKey.set(key, placed);
      historyStart.set(
        key,
        // Art. 24 ust. 10 updof: FIFO runs by actual acquisition date, so a
        // fully dated snapshot is not older than its own earliest date.
        rows.every((pos) => pos.acquisitionDate)
          ? placed[0].datetime.getTime()
          : Math.min(undatedTime, placed[0].datetime.getTime()),
      );
    }

    const { holdings } = simulate(yearEnd);
    for (const [key, placed] of placedByKey) {
      const shielded = transferredOut.has(key);
      const protectedUntil = shielded ? { protectedUntil: yearEnd } : {};
      const first = placed[0].pos;
      const snapshotQty = placed.reduce((sum, row) => sum + row.seedQty, 0);
      const implied = holdings.get(key) ?? 0;
      const eps = Math.max(snapshotQty, 1) * 1e-9;
      const start = historyStart.get(key) ?? yearEnd;
      const startFactor = splitFactor(events, key, start, yearEnd, accounts);
      // Shares the imported history does not explain (end-of-`year` units),
      // provisionally one lot older than every imported trade since the
      // previous snapshot, priced like the oldest row.
      const unexplained = snapshotQty - implied;
      const historyLot = (quantity: number): TimelineEvent => ({
        kind: 'carry-in',
        datetime: new Date(start),
        key,
        quantity: quantity / startFactor,
        costPerSharePln: (first.costPln / first.quantity) * startFactor,
        costMissing: first.costMissing,
        rateUnavailable: first.rateUnavailable,
        ...protectedUntil,
      });

      const inconsistent =
        unexplained < -eps ||
        simulateHoldings(
          [...events, ...seeded, historyLot(Math.max(unexplained, 0))].toSorted(
            compareEvents,
          ),
          yearEnd,
          isinMapFor,
          accounts,
        ).shortfalls.has(key);
      if (inconsistent) {
        args.onWarning?.({
          kind: 'carry-in-inconsistent',
          symbol: first.symbol,
          isin: first.isin,
          year,
          carryInQuantity: snapshotQty,
          impliedQuantity: implied,
          ...accountField(first.account),
        });
        continue;
      }

      // FIFO: later sells consume that oldest lot before any imported buy, so
      // what survives of it at the end of `year` is the part of the snapshot
      // the imported buys do not explain. The rest of it was sold by imported
      // sells and is seeded at `start`.
      const withoutLaterBuys = [...events, ...seeded].filter(
        (e) =>
          !(
            e.kind === 'trade' &&
            e.trade.type === 'buy' &&
            lotKey(e.trade) === key &&
            e.datetime.getTime() > start
          ),
      );
      const left =
        simulateHoldings(
          [...withoutLaterBuys, historyLot(unexplained)].toSorted(
            compareEvents,
          ),
          yearEnd,
          isinMapFor,
          accounts,
        ).holdings.get(key) ?? 0;
      const survives = Math.min(Math.max(left, 0), unexplained);
      if (unexplained - survives > eps) {
        seeded.push(historyLot(unexplained - survives));
      }

      // Imported buys explain the rest of the snapshot: drop the
      // latest-acquired shares first.
      const covered = snapshotQty - survives;
      if (covered > eps) {
        let remaining = covered;
        for (const row of placed.toReversed()) {
          if (remaining <= eps) break;
          const used = Math.min(remaining, row.seedQty);
          row.seedQty -= used;
          remaining -= used;
          if (row.pos.acquisitionDate) {
            args.onDateConflict({
              key,
              until: yearEnd,
              acquisitionDate: row.pos.acquisitionDate,
              finding: {
                code: 'carry-in-date-conflict',
                detail: {
                  symbol: row.pos.symbol,
                  isin: row.pos.isin,
                  ...accountField(row.pos.account),
                  date: row.pos.acquisitionDate,
                  quantity: used,
                },
              },
            });
          }
          if (
            row.seedQty > eps &&
            !row.pos.costMissing &&
            row.pos.costPln > 0
          ) {
            args.onWarning?.({
              kind: 'carry-in-cost-prorated',
              symbol: row.pos.symbol,
              isin: row.pos.isin,
              year,
              carryInQuantity: row.pos.quantity,
              seededQuantity: row.seedQty,
              ...accountField(row.pos.account),
            });
          }
        }
        args.onWarning?.({
          kind: 'carry-in-overlap',
          symbol: first.symbol,
          isin: first.isin,
          year,
          carryInQuantity: snapshotQty,
          coveredQuantity: covered,
          ...accountField(first.account),
        });
      }

      for (const row of placed) {
        if (row.seedQty <= eps) continue;
        const factor = splitFactor(
          events,
          key,
          row.datetime.getTime(),
          yearEnd,
          accounts,
        );
        const quantity = row.seedQty / factor;
        const costPln = (row.pos.costPln * row.seedQty) / row.pos.quantity;
        seeded.push({
          kind: 'carry-in',
          datetime: row.datetime,
          key,
          quantity,
          costPerSharePln: costPln / quantity,
          costMissing: row.pos.costMissing,
          rateUnavailable: row.pos.rateUnavailable,
          ...protectedUntil,
        });
      }
    }
  }
  return seeded;
}

/** A transfer dated in (`after`, `until`] that draws from the queue `key`. */
function isTransferOutOf(
  event: TimelineEvent,
  key: string,
  after: number,
  until: number,
  isinMapFor: IsinMapFor,
): boolean {
  if (event.kind !== 'action' || !isTransfer(event.action)) return false;
  const time = event.datetime.getTime();
  if (time <= after || time > until) return false;
  return (
    transferSourceKeys({
      keys: [key],
      action: event.action,
      symbolToIsin: isinMapFor(event.action.fromAccount ?? ''),
    }).length > 0
  );
}

/**
 * Move shares between accounts (not a disposal: no proceeds, no income). Only
 * what the source holds moves; the rest is a shortfall and drafts the
 * destination's later sells, because their FIFO order is then unknown.
 */
function processTransfer(args: {
  action: EnrichedCorporateAction;
  at: number;
  isinMapFor: IsinMapFor;
  taintedQueues: Set<string>;
  transferShort: Map<string, { account: string; missing: number }[]>;
  lotQueues: Map<string, FifoLot[]>;
  transferShortfalls: TransferShortfall[];
}): void {
  const { action, lotQueues, taintedQueues } = args;
  if (!isTransfer(action)) return;
  const quantity = action.quantity ?? 0;
  const sourceKeys = transferSourceKeys({
    keys: lotQueues.keys(),
    action,
    symbolToIsin: args.isinMapFor(action.fromAccount ?? ''),
  });
  const destKey = transferDestKey({
    action,
    symbolToIsin: args.isinMapFor(action.toAccount ?? ''),
  });
  const { missing } = moveLots({
    lotQueues,
    sourceKeys,
    destKey,
    quantity,
    at: args.at,
    epsilon: Math.min(Math.max(quantity, 1) * 1e-9, 1e-8),
  });
  if (missing > 0) {
    args.transferShortfalls.push({ action, missing });
    const entries = args.transferShort.get(destKey) ?? [];
    entries.push({ account: action.fromAccount ?? '', missing });
    args.transferShort.set(destKey, entries);
  }
  if (missing > 0 || sourceKeys.some((key) => taintedQueues.has(key))) {
    taintedQueues.add(destKey);
  }
}

interface ActionArgs {
  action: EnrichedCorporateAction;
  isinMapFor: IsinMapFor;
  isNewSplit: (key: string, action: EnrichedCorporateAction) => boolean;
  taintedQueues: Set<string>;
  lotQueues: Map<string, FifoLot[]>;
  shortQueues: Map<string, ShortLot[]>;
  mergedShorts: MergedShort[];
  borrowSpans: BorrowSpan[];
  shortUnits: Map<string, number>;
  results: TradeResult[];
  taxPeriod: TaxPeriod;
  symbolCountryMap: Map<string, string>;
  notices: NoticeRows;
  flatRateIncome: FlatRateIncome[];
  /** Whether merger treatments apply; see `onFlatRateIncome`. */
  applyTreatments: boolean;
}

function processAction(
  args: ActionArgs & { accounts: readonly string[] },
): void {
  const { action } = args;
  const targets = actionTargets(action, args.accounts);
  if (action.type === 'stock-split') {
    const detail: CalculationNoticeDetail = {
      symbol: action.symbol,
      isin: action.isin,
      ...accountField(action.account),
      date: action.datetime,
    };
    for (const target of targets) {
      applySplitToQueue({ ...args, ...target, detail });
    }
    return;
  }

  // A row without an account covers every account, so its totals are shared out
  // by the old shares each one holds.
  const held = targets.reduce(
    (sum, { key }) =>
      sum +
      (args.lotQueues.get(key) ?? []).reduce((q, lot) => q + lot.quantity, 0),
    0,
  );
  const { cashPerShare, cashMismatch } = mergerCashPerShare({ action, held });
  const inPeriod = isInPeriod({
    datetime: action.datetime,
    taxPeriod: args.taxPeriod,
  });
  const detail: CalculationNoticeDetail = {
    symbol: action.symbol,
    isin: action.isin,
    ...accountField(action.account),
    date: action.datetime,
    quantity: held,
  };
  if (held > 0 && cashMismatch && inPeriod) {
    addNotice(args.notices, 'merger-cash-mismatch', {
      ...detail,
      amount: action.cashTotalProceeds,
      currency: action.cashCurrency,
    });
  }

  // A cash-only buyout is an ordinary sale and needs no treatment.
  const exchangesShares = (action.conversionRatio ?? 0) > 0;
  const treatment = args.applyTreatments ? action.mergerTreatment : undefined;
  let finding: LotFinding | undefined;
  if (exchangesShares && !treatment) {
    finding = { code: 'merger-unclassified', detail };
  } else if (
    exchangesShares &&
    treatment === 'taxable' &&
    !((action.newSharesValue ?? 0) > 0)
  ) {
    finding = { code: 'merger-value-missing', detail };
  }
  if (finding && held > 0 && inPeriod) {
    addNotice(args.notices, finding.code, finding.detail);
  }

  for (const target of targets) {
    applyMergerToQueue({
      ...args,
      ...target,
      held,
      cashPerShare,
      treatment,
      finding,
      detail,
      inPeriod,
    });
  }
}

/**
 * Cash per old share. The statement's total is exact while the rate per share
 * is rounded, so the total is used when both agree within 1%. A larger
 * difference usually means that the imported history lacks shares.
 */
function mergerCashPerShare(args: {
  action: EnrichedCorporateAction;
  held: number;
}): { cashPerShare: number; cashMismatch: boolean } {
  const cashPerShare = args.action.cashPerShare ?? 0;
  const total = args.action.cashTotalProceeds;
  if (total === undefined || args.held <= 0) {
    return { cashPerShare, cashMismatch: false };
  }
  const product = args.held * cashPerShare;
  return Math.abs(total - product) <= product * 0.01
    ? { cashPerShare: total / args.held, cashMismatch: false }
    : { cashPerShare, cashMismatch: true };
}

function applySplitToQueue(
  args: ActionArgs & { key: string; detail: CalculationNoticeDetail },
): void {
  const { action, lotQueues, key } = args;
  const lots = lotQueues.get(key);
  const shorts = args.shortQueues.get(key);
  if (!lots?.length && !shorts?.length) return;
  // The same split reported by two sources applies once per queue.
  if (!args.isNewSplit(key, action)) return;
  if (splitRatio(action) === undefined) {
    // Not applied: the lots keep their quantity, and a result that uses them is
    // a draft until the ratio is corrected.
    const finding: LotFinding = {
      code: 'split-ratio-invalid',
      detail: args.detail,
    };
    for (const lot of [...(lots ?? []), ...(shorts ?? [])]) {
      lot.findings = [...(lot.findings ?? []), finding];
    }
    return;
  }
  if (lots && lots.length > 0) {
    const newLots = applyStockSplit({
      lots,
      numerator: action.numerator,
      denominator: action.denominator,
    });
    lotQueues.set(key, newLots);
  }
  if (shorts && shorts.length > 0) {
    args.shortQueues.set(
      key,
      applyShortSplit({
        lots: shorts,
        numerator: action.numerator,
        denominator: action.denominator,
      }),
    );
  }
  args.shortUnits.set(
    key,
    ((args.shortUnits.get(key) ?? 1) * action.numerator) / action.denominator,
  );
}

function applyMergerToQueue(
  args: ActionArgs & {
    account: string;
    key: string;
    /** Old shares in all queues the merger applies to. */
    held: number;
    cashPerShare: number;
    treatment: EnrichedCorporateAction['mergerTreatment'];
    /** Open question about this merger, passed on to the new lots. */
    finding: LotFinding | undefined;
    detail: CalculationNoticeDetail;
    inPeriod: boolean;
  },
): void {
  const { action, lotQueues, key, inPeriod } = args;
  const lots = lotQueues.get(key);
  const shorts = args.shortQueues.get(key);

  // Mergers are applied to long lots only. A short position in the merged
  // instrument is dropped and reported, since its result is not calculated.
  if (shorts && shorts.length > 0) {
    args.shortQueues.delete(key);
    for (const lot of shorts) {
      args.borrowSpans.push({
        opening: lot.opening,
        endedAt: action.datetime,
        quantity: lot.quantity / (args.shortUnits.get(key) ?? 1),
      });
    }
    if (inPeriod) {
      for (const position of openShortPositions(new Map([[key, shorts]]))) {
        args.mergedShorts.push({ position, date: action.datetime });
      }
    }
  }
  if (!lots || lots.length === 0) return;

  const quantity = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const newSharesValue =
    action.newSharesValue === undefined
      ? undefined
      : (action.newSharesValue * quantity) / args.held;
  const mergerResult = applyMerger({
    lots,
    conversionRatio: action.conversionRatio ?? 0,
    cashPerShare: args.cashPerShare,
    cashCurrency: action.cashCurrency ?? '',
    cashExchangeRate: action.cashExchangeRate,
    newSharesValue,
    treatment: args.treatment,
    mergedAt: action.datetime,
  });

  // Remove old symbol lots
  lotQueues.delete(key);

  // Move new lots to target symbol
  const targetKey = mergerTargetKey(
    action,
    args.account,
    args.isinMapFor(args.account),
  );
  if (targetKey && args.taintedQueues.has(key)) {
    args.taintedQueues.add(targetKey);
  }
  // Art. 24 ust. 8db pkt 1 updof: an exchange is not neutral for shares that
  // were themselves allotted in a merger. Only the user can tell whether each
  // step was a merger in that sense (KIS 718309: a 1:1 replacement within one
  // issuer is not), so this warns and changes nothing.
  const repeated =
    args.treatment === 'neutral' &&
    mergerResult.newLots.length > 0 &&
    lots.some((lot) => lot.fromMerger);
  if (repeated && inPeriod) {
    addNotice(args.notices, 'merger-neutral-repeated', args.detail);
  }
  if (mergerResult.newLots.length > 0 && targetKey) {
    const finding: LotFinding | undefined = repeated
      ? { code: 'merger-neutral-repeated', detail: args.detail }
      : args.finding;
    insertLots({
      queue: getOrCreateLots(lotQueues, targetKey),
      lots: finding
        ? mergerResult.newLots.map((lot) => ({
            ...lot,
            findings: [...(lot.findings ?? []), finding],
          }))
        : mergerResult.newLots,
    });
  }
  if (!inPeriod) return;

  const costBasisMissing =
    mergerResult.costMissing || args.taintedQueues.has(key)
      ? { costBasisMissing: true }
      : {};
  const usesOldCost = () => {
    for (const { findings = [] } of lots) {
      for (const f of findings) addNotice(args.notices, f.code, f.detail);
    }
  };

  if (args.treatment && mergerResult.newLots.length > 0) {
    // Income from participation in profits (art. 24 ust. 5 pkt 6 and 7a updof),
    // taxed at 19% without costs (art. 30a ust. 1 pkt 4 and ust. 6).
    const income = {
      symbol: action.symbol,
      isin: action.isin,
      ...accountField(args.account),
      date: action.datetime,
    };
    const rateUnavailable =
      action.cashRateUnavailable || !(action.cashExchangeRate > 0);
    if (mergerResult.cashProceeds > 0) {
      // The cash depends on the number of shares, not on their cost.
      for (const f of lots.flatMap((lot) => lot.findings ?? [])) {
        if (f.code === 'split-ratio-invalid') {
          addNotice(args.notices, f.code, f.detail);
        }
      }
      args.flatRateIncome.push({
        ...income,
        kind: 'merger-cash',
        currency: mergerResult.cashCurrency,
        amount: mergerResult.cashProceeds,
        exchangeRate: action.cashExchangeRate,
        amountPln: mergerResult.cashProceeds * action.cashExchangeRate,
        rateUnavailable,
      });
    }
    if (args.treatment === 'taxable' && (newSharesValue ?? 0) > 0) {
      usesOldCost();
      // A gain of 0 is reported only when a missing rate may hide a real one.
      if (mergerResult.gainPln > 0 || rateUnavailable) {
        args.flatRateIncome.push({
          ...income,
          kind: 'merger-gain',
          currency: 'PLN',
          amount: mergerResult.gainPln,
          exchangeRate: 1,
          amountPln: mergerResult.gainPln,
          rateUnavailable: rateUnavailable || mergerResult.costRateUnavailable,
          ...costBasisMissing,
        });
      }
    }
    return;
  }

  // Record cash proceeds as synthetic sell
  if (mergerResult.cashProceeds > 0) {
    usesOldCost();
    const cashExRate = action.cashExchangeRate;
    const proceedsPln = mergerResult.cashProceeds * cashExRate;
    const costPln = mergerResult.cashCostPln;
    args.results.push({
      symbol: action.symbol,
      datetime: action.datetime,
      type: 'sell',
      source: 'corporate-action',
      quantity: 0,
      price: 0,
      proceeds: mergerResult.cashProceeds,
      commission: 0,
      currency: mergerResult.cashCurrency,
      exchangeRate: cashExRate,
      proceedsPln,
      costPln,
      gainLossPln: proceedsPln - costPln,
      taxPln: Math.max(proceedsPln - costPln, 0) * TAX_RATE,
      rateUnavailable:
        action.cashRateUnavailable || mergerResult.costRateUnavailable,
      costRateUnavailable: mergerResult.costRateUnavailable,
      country: args.symbolCountryMap.get(action.symbol) ?? 'XX',
      foreignTaxPln: 0,
      foreignTaxOriginal: 0,
      ...costBasisMissing,
    });
  }
}

function processTrade(args: {
  trade: EnrichedTrade;
  lotQueues: Map<string, FifoLot[]>;
  shortQueues: Map<string, ShortLot[]>;
  borrowSpans: BorrowSpan[];
  shortUnits: Map<string, number>;
  results: TradeResult[];
  disposal: DisposalContext;
  symbolCountryMap: Map<string, string>;
  /** Queues that sold shares they did not hold: every later sell is a draft. */
  taintedQueues: Set<string>;
  transferShort: Map<string, { account: string; missing: number }[]>;
  shortfalls: ShortfallRequest[];
  unmatchedShortCovers: UnmatchedShortCover[];
}): void {
  const { trade, lotQueues, results, disposal } = args;
  const key = lotKey(trade);
  // Float subtraction leaves ~1e-15 residue (e.g. 0.1+0.2 != 0.3).
  // Compare against epsilon scaled to trade size, capped so a real
  // fractional shortfall cannot disappear on very large trades.
  const qtyEpsilon = Math.min(
    Math.max(Math.abs(trade.quantity), 1) * 1e-9,
    1e-8,
  );

  if (trade.type === 'buy') {
    const commissionPln = trade.commission * trade.commissionExchangeRate;
    const commissionPerSharePln =
      trade.quantity > 0 ? commissionPln / trade.quantity : 0;

    // A buy covers open short lots FIFO first. The short-sale income is
    // determined on the cover date (art. 24 ust. 13–14 updof): the opening
    // sale's proceeds less the cover price and both commissions.
    let remainingQty = trade.quantity;
    const shorts = args.shortQueues.get(key);
    let coveredQty = 0;
    let coverProceedsPln = 0;
    let coverProceedsOriginal = 0;
    let openingCommissionPln = 0;
    let openingCommissionOriginal = 0;
    let coverPricePln = 0;
    let coverCommissionPln = 0;
    let foreignTaxOriginal = 0;
    let foreignTaxPln = 0;
    const spans: BorrowSpan[] = [];
    let earliestOpenedAt: Date | undefined;
    let firstCurrency: string | undefined;
    let firstRate: number | undefined;
    let proceedsRateUnavailable = false;
    const findings = new Set<LotFinding>();
    if (shorts) {
      while (remainingQty > qtyEpsilon && shorts.length > 0) {
        const lot = shorts[0];
        const usedQty = Math.min(remainingQty, lot.quantity);
        coveredQty += usedQty;
        coverProceedsPln += usedQty * lot.proceedsPerSharePln;
        coverProceedsOriginal += usedQty * lot.proceedsPerShare;
        openingCommissionPln += usedQty * lot.commissionPerSharePln;
        openingCommissionOriginal += usedQty * lot.commissionPerShare;
        coverPricePln += usedQty * trade.price * trade.exchangeRate;
        coverCommissionPln += usedQty * commissionPerSharePln;
        foreignTaxOriginal += usedQty * lot.foreignTaxPerShare;
        foreignTaxPln += usedQty * lot.foreignTaxPerSharePln;
        spans.push({
          opening: lot.opening,
          cover: trade,
          quantity: usedQty / (args.shortUnits.get(key) ?? 1),
        });
        firstCurrency ??= lot.currency;
        firstRate ??= lot.exchangeRate;
        if (lot.rateUnavailable) proceedsRateUnavailable = true;
        for (const finding of lot.findings ?? []) findings.add(finding);
        if (earliestOpenedAt === undefined || lot.openedAt < earliestOpenedAt) {
          earliestOpenedAt = lot.openedAt;
        }

        remainingQty -= usedQty;
        if (lot.quantity - usedQty <= qtyEpsilon) shorts.shift();
        else lot.quantity -= usedQty;
      }
      if (shorts.length === 0) args.shortQueues.delete(key);
    }

    if (coveredQty > qtyEpsilon) {
      const costPln = coverPricePln + coverCommissionPln + openingCommissionPln;
      const gainLossPln = coverProceedsPln - costPln;
      if (
        countsInPeriod({
          context: disposal,
          trade,
          quantity: coveredQty,
          amount: coverProceedsOriginal,
          currency: firstCurrency ?? trade.currency,
          amountPln: coverProceedsPln,
        })
      ) {
        for (const { code, detail } of findings) {
          addNotice(disposal.notices, code, detail);
        }
        const result: TradeResult = {
          symbol: trade.symbol,
          datetime: trade.datetime,
          ...taxDateFields(trade),
          type: 'sell',
          source: trade.source ?? 'trade',
          quantity: coveredQty,
          price: coverProceedsOriginal / coveredQty,
          proceeds: coverProceedsOriginal,
          commission: openingCommissionOriginal,
          currency: firstCurrency ?? trade.currency,
          exchangeRate:
            coverProceedsOriginal > 0
              ? coverProceedsPln / coverProceedsOriginal
              : (firstRate ?? trade.exchangeRate),
          proceedsPln: coverProceedsPln,
          costPln,
          sellCommissionPln: openingCommissionPln,
          coverCommissionPln,
          gainLossPln,
          taxPln: Math.max(gainLossPln, 0) * TAX_RATE,
          rateUnavailable: trade.rateUnavailable || proceedsRateUnavailable,
          costRateUnavailable: trade.rateUnavailable,
          country: args.symbolCountryMap.get(trade.symbol) ?? 'XX',
          foreignTaxPln,
          foreignTaxOriginal,
          short: true,
          openedAt: earliestOpenedAt ?? trade.datetime,
        };
        results.push(result);
        for (const span of spans) span.result = result;
      }
      args.borrowSpans.push(...spans);
    }

    if (remainingQty > qtyEpsilon) {
      // The rest of a `close-open` buy is a real long position, unless there was
      // no short to close at all.
      if (
        trade.positionEffect === 'close' ||
        (trade.positionEffect === 'close-open' && coveredQty <= qtyEpsilon)
      ) {
        // Buy marked as closing a short without an opening short sale in the
        // imported history: the opening proceeds are unknown. Flag the form
        // as a draft; the remainder is still kept as a long lot for later
        // sells.
        args.unmatchedShortCovers.push({ trade, quantity: remainingQty });
      }

      const lots = getOrCreateLots(lotQueues, key);
      // Incentive shares: income taxed at acquisition is part of the cost.
      const incentive = isIncentiveBuy(trade)
        ? incentiveExtraCost(trade)
        : undefined;
      const rateUnavailable =
        trade.rateUnavailable || (incentive?.rateUnavailable ?? false);
      const costPerSharePln =
        trade.price * trade.exchangeRate +
        (trade.quantity > 0 && incentive
          ? incentive.extraCostPln / trade.quantity
          : 0);

      lots.push({
        quantity: remainingQty,
        costPerSharePln,
        commissionPerSharePln,
        rateUnavailable,
        ...(incentive?.costMissing ? { costMissing: true } : {}),
        acquiredAt: trade.datetime,
        buy: trade,
      });

      // A buy has no income: it is listed in the year it was executed.
      if (
        isInPeriod({ datetime: trade.datetime, taxPeriod: disposal.taxPeriod })
      ) {
        const fraction = trade.quantity > 0 ? remainingQty / trade.quantity : 0;
        results.push({
          symbol: trade.symbol,
          datetime: trade.datetime,
          ...taxDateFields(trade),
          type: 'buy',
          source: trade.source ?? 'trade',
          quantity: remainingQty,
          price: trade.price,
          proceeds: 0,
          commission: trade.commission * fraction,
          currency: trade.currency,
          exchangeRate: trade.exchangeRate,
          proceedsPln: 0,
          costPln: 0,
          gainLossPln: 0,
          taxPln: 0,
          rateUnavailable,
          country: args.symbolCountryMap.get(trade.symbol) ?? 'XX',
          foreignTaxPln: 0,
          foreignTaxOriginal: 0,
        });
      }
    }
    return;
  }

  // Sell — consume long lots FIFO. If the broker marked the remainder as an
  // opening trade, it opens (or adds to) a short position instead of being an
  // unexplained shortfall.
  // Gross proceeds go to PIT-38 poz. 22; the sell commission is a cost
  // (poz. 23) per the MF PIT-38 brochure, so gain/loss is unchanged.
  const lots = getOrCreateLots(lotQueues, key);
  let totalCostPln = 0;
  let remainingQty = trade.quantity;
  let costRateUnavailable = false;
  let costMissing = false;
  const findings = new Set<LotFinding>();

  while (remainingQty > qtyEpsilon && lots.length > 0) {
    const lot = lots[0];
    const usedQty = Math.min(remainingQty, lot.quantity);
    if (lot.rateUnavailable) costRateUnavailable = true;

    totalCostPln += usedQty * (lot.costPerSharePln + lot.commissionPerSharePln);
    remainingQty -= usedQty;
    if (lot.costMissing) costMissing = true;
    for (const finding of lot.findings ?? []) findings.add(finding);

    if (lot.quantity - usedQty <= qtyEpsilon) {
      lots.shift();
    } else {
      lot.quantity -= usedQty;
    }
  }

  // A `close-open` sell must have closed some long shares; if none are known,
  // the split is unknown and the sell stays a shortfall.
  const opensShort =
    trade.positionEffect === 'open' ||
    (trade.positionEffect === 'close-open' &&
      trade.quantity - remainingQty > qtyEpsilon);
  const shortOpenQty =
    remainingQty > qtyEpsilon && opensShort ? remainingQty : 0;

  if (shortOpenQty > 0) {
    // Opening short sale: proceeds are deferred to the cover date (art. 24
    // ust. 13–14 updof). Covers consume these lots FIFO (art. 24 ust. 10).
    // Foreign tax on the opening sale is creditable with that income (art. 30b
    // ust. 5a), so it stays on the lot too.
    const foreignTaxPerShare =
      trade.quantity > 0
        ? Math.max(trade.foreignTax ?? 0, 0) / trade.quantity
        : 0;
    const shorts = getOrCreateShortLots(args.shortQueues, key);
    shorts.push({
      quantity: shortOpenQty,
      proceedsPerSharePln:
        trade.quantity > 0
          ? (trade.proceeds * trade.exchangeRate) / trade.quantity
          : 0,
      commissionPerSharePln:
        trade.quantity > 0
          ? (trade.commission * trade.commissionExchangeRate) / trade.quantity
          : 0,
      proceedsPerShare:
        trade.quantity > 0 ? trade.proceeds / trade.quantity : 0,
      commissionPerShare:
        trade.quantity > 0 ? trade.commission / trade.quantity : 0,
      price: trade.price,
      currency: trade.currency,
      exchangeRate: trade.exchangeRate,
      ...(trade.rateUnavailable ? { rateUnavailable: true } : {}),
      openedAt: trade.datetime,
      symbol: trade.symbol,
      isin: trade.isin,
      account: trade.account,
      foreignTaxPerShare,
      foreignTaxPerSharePln:
        foreignTaxPerShare * (trade.foreignTaxExchangeRate ?? 0),
      opening: trade,
    });
  } else if (remainingQty > qtyEpsilon) {
    // The account sold shares its history does not explain: they cost 0 and
    // the result is a draft. Nothing is moved between accounts.
    costMissing = true;
    args.taintedQueues.add(key);
    let unexplained = remainingQty;
    const explained: { account: string; quantity: number }[] = [];
    for (const entry of args.transferShort.get(key) ?? []) {
      const used = Math.min(unexplained, entry.missing);
      if (used <= 0) continue;
      entry.missing -= used;
      unexplained -= used;
      explained.push({ account: entry.account, quantity: used });
    }
    args.shortfalls.push({ trade, missing: remainingQty, explained });
  }
  if (args.taintedQueues.has(key)) costMissing = true;

  const closedQty = trade.quantity - shortOpenQty;
  if (closedQty <= qtyEpsilon) return;

  const fraction = trade.quantity > 0 ? closedQty / trade.quantity : 0;
  const proceedsPln = trade.proceeds * trade.exchangeRate * fraction;
  const sellCommissionPln =
    trade.commission * trade.commissionExchangeRate * fraction;
  totalCostPln += sellCommissionPln;

  if (
    countsInPeriod({
      context: disposal,
      trade,
      quantity: closedQty,
      amount: trade.proceeds * fraction,
      currency: trade.currency,
      amountPln: proceedsPln,
    })
  ) {
    for (const { code, detail } of findings) {
      addNotice(disposal.notices, code, detail);
    }
    const foreignTaxOriginal = Math.max(trade.foreignTax ?? 0, 0) * fraction;
    results.push({
      symbol: trade.symbol,
      datetime: trade.datetime,
      ...taxDateFields(trade),
      type: 'sell',
      source: trade.source ?? 'trade',
      quantity: closedQty,
      price: trade.price,
      proceeds: trade.proceeds * fraction,
      commission: trade.commission * fraction,
      currency: trade.currency,
      exchangeRate: trade.exchangeRate,
      proceedsPln,
      costPln: totalCostPln,
      sellCommissionPln,
      gainLossPln: proceedsPln - totalCostPln,
      taxPln: Math.max(proceedsPln - totalCostPln, 0) * TAX_RATE,
      rateUnavailable: trade.rateUnavailable || costRateUnavailable,
      costRateUnavailable,
      country: args.symbolCountryMap.get(trade.symbol) ?? 'XX',
      foreignTaxPln: foreignTaxOriginal * (trade.foreignTaxExchangeRate ?? 0),
      foreignTaxOriginal,
      ...(costMissing ? { costBasisMissing: true } : {}),
    });
  }
}
