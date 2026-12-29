import type { WarningCode } from '../parsers/shared/warning-codes.js';
import {
  TAX_RATE,
  type CalculationNotice,
  type CalculationNoticeDetail,
  type CalculationOptions,
  type EnrichedCarryInPosition,
  type CreditInterestResult,
  type DividendResult,
  type EnrichedCorporateAction,
  type EnrichedCreditInterest,
  type EnrichedOtherCost,
  type EnrichedRawDividend,
  type EnrichedTrade,
  type EnrichedTransactionFee,
  type EnrichedWithholdingTax,
  type ImportWarning,
  type NoticeCode,
  type Pit38Fields,
  type PitZgFields,
  type PriorYearLoss,
  type TaxPeriod,
  type TaxSummary,
  type Trade,
  type TradeDateBasis,
  type TradeResult,
} from '../types.js';
import {
  sumCost,
  sumCreditInterestForeignTax,
  sumCreditInterestIncome,
  sumDeductibleWithholding,
  sumDividendAddBack,
  sumDividendIncome,
  sumMergerIncome,
  sumOtherCosts,
  sumProceeds,
  sumWithholding,
} from './aggregates.js';
import {
  calculateCapitalGains,
  type CarryInWarning,
  type FlatRateIncome,
} from './capital-gains.js';
import { calculateCreditInterest } from './credit-interest.js';
import { calculateDividends } from './dividends.js';
import { type ApplyLossCarryForwardResult } from './loss-carry-forward.js';
import { isInTaxPeriod } from './period.js';
import { buildPitZg } from './pit-zg.js';
import {
  buildPit38,
  computeLossDeduction,
  creditLimitIncome,
} from './pit38.js';
import { roundToGrosz } from './rounding.js';
import { resolveSettlementDate } from './settlement.js';

/** What the calculation needs to know about a session for the year before. */
export interface PreviousYearSession {
  tradeDateBasis: TradeDateBasis;
  calculated: boolean;
  /** Its trades; used only when the two sessions use different date bases. */
  trades: readonly Trade[];
}

export interface CalculateTaxesArgs {
  trades: EnrichedTrade[];
  dividends: EnrichedRawDividend[];
  transactionFees?: EnrichedTransactionFee[] | undefined;
  /** Costs of any year (poz. 23); only those of the tax period are used. */
  otherCosts?: EnrichedOtherCost[] | undefined;
  creditInterests?: EnrichedCreditInterest[] | undefined;
  withholdingTaxes: EnrichedWithholdingTax[];
  corporateActions: EnrichedCorporateAction[];
  carryInPositions: EnrichedCarryInPosition[];
  /**
   * Prior-year capital losses (art. 9 ust. 3 updof). Replaces the legacy
   * single-number `priorYearLoss` field — each year carries its own residual
   * and deduction method.
   */
  priorLosses?: PriorYearLoss[] | undefined;
  taxPeriod: TaxPeriod;
  symbolCountryMap?: Map<string, string> | undefined;
  /**
   * Country map for dividends: `symbolCountryMap` plus the ADR issuer country.
   * Defaults to `symbolCountryMap`.
   */
  dividendSymbolCountryMap?: Map<string, string> | undefined;
  adrCountryConflicts?: ReadonlySet<string> | undefined;
  /**
   * Symbols whose rows carry ISINs of different countries and whose country the
   * user did not set, per purpose (see `findIsinCountryConflicts`).
   */
  isinCountryConflicts?:
    | { gains: ReadonlySet<string>; dividends: ReadonlySet<string> }
    | undefined;
  showDividendsInPitZg?: boolean | undefined;
  /**
   * Options of the session. The settlement basis also needs `taxDate` on the
   * trades. Absent = the rules from before options existed.
   */
  options?: CalculationOptions | undefined;
  /** Sessions for the year before the tax period. */
  previousYearSessions?: readonly PreviousYearSession[] | undefined;
  /**
   * Credit taken in earlier years for the tax refunded in this one, PLN. Absent
   * = not known.
   */
  refundCreditClaimedPln?: number | undefined;
  /** Imported rows left out of the result; see `countSkippedIncomeRows`. */
  skippedRowCount?: number | undefined;
}

export interface TaxCalculationResult {
  trades: TradeResult[];
  dividends: DividendResult[];
  creditInterests: CreditInterestResult[];
  summary: TaxSummary;
  pit38: Pit38Fields;
  pitZg: PitZgFields[];
  /** Per-year breakdown of how prior-year losses were applied. */
  lossDeduction: ApplyLossCarryForwardResult;
  /** Carry-ins (partly) covered by imported prior-year trades. */
  carryInWarnings: CarryInWarning[];
}

/** Orchestrate full tax calculation pipeline */
export function calculateTaxes(args: CalculateTaxesArgs): TaxCalculationResult {
  const {
    trades,
    transactionFees = [],
    creditInterests = [],
    withholdingTaxes,
    corporateActions,
    carryInPositions,
    priorLosses,
    taxPeriod,
    showDividendsInPitZg,
    options,
  } = args;

  const countryMap = args.symbolCountryMap ?? new Map<string, string>();

  const carryInWarnings: CarryInWarning[] = [];
  const notices: CalculationNotice[] = [];
  const onNotice = (notice: CalculationNotice): void => {
    notices.push(notice);
  };
  const flatRateIncome: FlatRateIncome[] = [];
  const tradeResults = calculateCapitalGains({
    trades,
    corporateActions,
    carryInPositions,
    taxPeriod,
    symbolCountryMap: countryMap,
    onWarning: (warning) => carryInWarnings.push(warning),
    onNotice,
    onFlatRateIncome: (income) => flatRateIncome.push(income),
    boundarySales: resolveBoundarySales(args),
    borrowFees:
      options?.shortBorrowFees === 'deduct'
        ? transactionFees.filter(isBorrowFee)
        : [],
  });

  const dividendResults = capAddBack({
    claimedPln: args.refundCreditClaimedPln,
    rows: calculateDividends({
      // Merger income is taxed like a dividend (art. 24 ust. 5 pkt 6 and 7a,
      // art. 30a ust. 1 pkt 4 updof): 19% in section G, without costs. It is not
      // in `sells`, so tax withheld on it is credited here and nowhere else.
      dividends: [
        ...args.dividends,
        ...flatRateIncome.map((income): EnrichedRawDividend => ({
          symbol: income.symbol,
          isin: income.isin,
          currency: income.currency,
          date: income.date,
          amount: income.amount,
          exchangeRate: income.exchangeRate,
          rateUnavailable: income.rateUnavailable,
          isMergerIncome: true,
        })),
      ],
      withholdingTaxes,
      transactionFees,
      reduceAdrFeesFromDividends: options?.reduceAdrFeesFromDividends ?? false,
      dividendCreditCap: options?.dividendCreditCap,
      taxPeriod,
      symbolCountryMap: args.dividendSymbolCountryMap ?? countryMap,
      adrCountryConflicts: args.adrCountryConflicts,
      isinCountryMap: countryMap,
      sells: trades
        .filter((trade) => trade.type === 'sell')
        .map((trade) => ({
          symbol: trade.symbol,
          isin: trade.isin,
          date: trade.datetime,
          settlementDate: resolveSettlementDate({ trade }).date,
        })),
      onNotice,
    }),
    onNotice,
  });
  const creditInterestResults = calculateCreditInterest({
    creditInterests,
    taxPeriod,
  });

  const otherCosts = deductibleOtherCosts({
    otherCosts: args.otherCosts ?? [],
    trades: tradeResults,
    taxPeriod,
    onNotice,
  });
  const otherCostsPln = sumOtherCosts({ rows: otherCosts });

  for (const notice of [
    findCountryConflicts({
      trades: tradeResults,
      dividends: dividendResults,
      conflicts: args.isinCountryConflicts,
    }),
    findBasisSwitchGap(args),
    findMissingPreviousDecember(args),
  ]) {
    if (notice) onNotice(notice);
  }
  if (args.skippedRowCount) {
    onNotice({
      code: 'skipped-rows',
      severity: 'info',
      count: args.skippedRowCount,
    });
  }

  // Single source of truth for poz. 30: computed from the grosz-rounded
  // poz. 28 and shared by the summary, the breakdown and PIT-38.
  const lossDeduction = computeLossDeduction({
    trades: tradeResults,
    otherCostsPln,
    priorLosses: priorLosses ?? [],
    year: taxPeriod.year,
  });

  const summary: TaxSummary = {
    ...buildSummary({
      tradeResults,
      dividendResults,
      creditInterestResults,
      flatRateIncome,
      otherCosts,
      year: taxPeriod.year,
      lossDeduction,
      carryInWarnings,
    }),
    options,
    notices,
  };

  const pit38 = buildPit38({
    trades: tradeResults,
    dividends: dividendResults,
    creditInterests: creditInterestResults,
    summary,
    priorLosses,
    lossDeduction,
    otherCostsPln,
  });
  const pitZg = buildPitZg({
    trades: tradeResults,
    dividends: dividendResults,
    showDividends: showDividendsInPitZg ?? false,
    taxBeforeCreditPln: pit38[33],
    totalIncomePln: creditLimitIncome({ trades: tradeResults }),
  });

  return {
    trades: tradeResults,
    dividends: dividendResults,
    creditInterests: creditInterestResults,
    summary,
    pit38,
    pitZg,
    lossDeduction,
    carryInWarnings,
  };
}

/** IBKR charges for borrowed shares, stored as positive amounts. */
function isBorrowFee(fee: EnrichedTransactionFee): boolean {
  return fee.description === 'Borrow Fee';
}

/**
 * Whether sales of the year before that settle in the tax period are counted.
 * The user's answer wins. Without one there is nothing to ask when that year
 * was calculated on the settlement date too: its result leaves these sales
 * out.
 */
function resolveBoundarySales(
  args: Pick<CalculateTaxesArgs, 'options' | 'previousYearSessions'>,
): CalculationOptions['boundarySales'] {
  const { options, previousYearSessions = [] } = args;
  if (options?.boundarySales) return options.boundarySales;
  const leftOutThere =
    previousYearSessions.length > 0 &&
    previousYearSessions.every(
      (s) => s.calculated && s.tradeDateBasis === 'settlement',
    );
  return leftOutThere ? 'this-year' : undefined;
}

/**
 * Limit the add-back of refunded tax to the credit taken for it: art. 45 ust.
 * 3a updof adds back only what was deducted earlier. The computed figure
 * assumes a full credit, which holds only if the earlier return claimed it.
 */
function capAddBack(args: {
  rows: DividendResult[];
  claimedPln: number | undefined;
  onNotice: (notice: CalculationNotice) => void;
}): DividendResult[] {
  const { rows, claimedPln } = args;
  const computedPln = sumDividendAddBack({ rows });
  if (roundToGrosz({ amount: computedPln }) <= 0) return rows;
  if (claimedPln === undefined) {
    args.onNotice(
      buildNotice({
        code: 'refund-add-back-assumed',
        severity: 'info',
        details: rows
          .filter((row) => (row.addBackPln ?? 0) > 0)
          .map((row) => ({
            symbol: row.symbol,
            date: row.date,
            amountPln: row.addBackPln,
          })),
      }),
    );
    return rows;
  }
  if (!(claimedPln < computedPln)) return rows;
  const share = Math.max(claimedPln, 0) / computedPln;
  return rows.map((row) =>
    row.addBackPln === undefined
      ? row
      : { ...row, addBackPln: row.addBackPln * share },
  );
}

/**
 * Other costs of the tax period (interest: art. 23 ust. 1 pkt 38b updof; fees:
 * KIS 716620). They are costs of income from sales, so in a year without a sale
 * they are left out with a notice instead of creating a loss.
 */
function deductibleOtherCosts(args: {
  otherCosts: readonly EnrichedOtherCost[];
  trades: readonly TradeResult[];
  taxPeriod: TaxPeriod;
  onNotice: (notice: CalculationNotice) => void;
}): EnrichedOtherCost[] {
  const rows = args.otherCosts.filter((cost) =>
    isInTaxPeriod({ date: cost.date, taxPeriod: args.taxPeriod }),
  );
  if (rows.length === 0 || args.trades.some((t) => t.type === 'sell')) {
    return rows;
  }
  args.onNotice(
    buildNotice({
      code: 'other-costs-without-sales',
      severity: 'info',
      details: rows.map((cost) => ({
        date: cost.date,
        amount: cost.amount,
        currency: cost.currency,
        amountPln: cost.amount * cost.exchangeRate,
      })),
    }),
  );
  return [];
}

function buildNotice(args: {
  code: NoticeCode;
  severity: CalculationNotice['severity'];
  details: CalculationNoticeDetail[];
}): CalculationNotice {
  const { code, severity, details } = args;
  const symbols = [...new Set(details.flatMap((d) => d.symbol ?? []))];
  return {
    code,
    severity,
    count: details.length,
    ...(symbols.length > 0 ? { symbols } : {}),
    details,
  };
}

/**
 * Results of the period whose foreign tax or dividend depends on a country that
 * their rows disagree on (art. 30a ust. 9 and 30b ust. 5a updof).
 */
function findCountryConflicts(args: {
  trades: readonly TradeResult[];
  dividends: readonly DividendResult[];
  conflicts: CalculateTaxesArgs['isinCountryConflicts'];
}): CalculationNotice | undefined {
  const { conflicts } = args;
  if (!conflicts) return undefined;
  const details = [
    ...args.trades
      .filter((t) => t.foreignTaxPln > 0 && conflicts.gains.has(t.symbol))
      .map((t) => ({ symbol: t.symbol, date: t.datetime })),
    ...args.dividends
      .filter((d) => !d.isInfo && conflicts.dividends.has(d.symbol))
      .map((d) => ({ symbol: d.symbol, date: d.date })),
  ];
  return details.length > 0
    ? buildNotice({ code: 'country-conflict', severity: 'draft', details })
    : undefined;
}

/** A sale, or a buy that the broker marked as closing a short. */
function isDisposal(trade: Trade): boolean {
  return trade.type === 'sell'
    ? trade.positionEffect !== 'open'
    : trade.positionEffect === 'close' || trade.positionEffect === 'close-open';
}

/** Tells the rows of one sale apart when two sessions imported its statement. */
function saleKey(trade: Trade): string {
  return [
    trade.symbol,
    trade.type,
    trade.datetime.getTime(),
    trade.quantity,
    trade.proceeds,
  ].join('|');
}

/**
 * Sales that no return contains: made in the year before, settled in the tax
 * period, while that year is calculated by settlement date and this one by
 * trade date. Using one basis for both years closes the gap.
 */
function findBasisSwitchGap(
  args: Pick<
    CalculateTaxesArgs,
    'options' | 'previousYearSessions' | 'taxPeriod' | 'trades'
  >,
): CalculationNotice | undefined {
  if (!args.options || args.options.tradeDateBasis === 'settlement') {
    return undefined;
  }
  const settled = (args.previousYearSessions ?? []).filter(
    (s) => s.tradeDateBasis === 'settlement',
  );
  if (settled.length === 0) return undefined;

  const { year } = args.taxPeriod;
  const isInGap = (trade: Trade): boolean =>
    isDisposal(trade) &&
    trade.datetime.getFullYear() === year - 1 &&
    resolveSettlementDate({ trade }).date.getFullYear() === year;
  // Both sessions may hold the statement of the year before.
  const dropped = settled.flatMap((s) => s.trades.filter(isInGap));
  const known = new Set(dropped.map(saleKey));
  const details = [
    ...dropped,
    ...args.trades.filter(
      (trade) => isInGap(trade) && !known.has(saleKey(trade)),
    ),
  ].map((trade) => ({
    symbol: trade.symbol,
    isin: trade.isin,
    account: trade.account,
    date: trade.datetime,
    taxDate: resolveSettlementDate({ trade }).date,
    quantity: trade.quantity,
    amount: trade.proceeds,
    currency: trade.currency,
  }));
  return details.length > 0
    ? buildNotice({ code: 'basis-switch-gap', severity: 'draft', details })
    : undefined;
}

/**
 * By settlement date, sales of the last days of December belong to the next
 * year, but the statement of that year does not list them. Without any trade
 * from that December the older statement is probably not imported.
 */
function findMissingPreviousDecember(
  args: Pick<CalculateTaxesArgs, 'options' | 'taxPeriod' | 'trades'>,
): CalculationNotice | undefined {
  if (args.options?.tradeDateBasis !== 'settlement') return undefined;
  const hasDecember = args.trades.some(
    ({ datetime }) =>
      datetime.getFullYear() === args.taxPeriod.year - 1 &&
      datetime.getMonth() === 11,
  );
  return hasDecember
    ? undefined
    : { code: 'check-previous-december', severity: 'info', count: 1 };
}

/** Skipped rows the parser recognised that may still be income. */
const SKIPPED_INCOME_CODES: ReadonlySet<string> = new Set<WarningCode>([
  'corporate-action-not-imported',
  'merger-not-imported',
  'return-of-capital',
  'rights-issue',
  'schwab-action',
  'securities-lending',
  'spin-off',
  'trades-not-stocks',
]);

/** The same rows in imports from before warnings had codes. */
const SKIPPED_INCOME_SECTIONS: ReadonlySet<string> = new Set([
  'Corporate Actions',
  'Schwab',
  'Trades',
]);

function mayHoldIncome(warning: ImportWarning): boolean {
  if (warning.kind === 'parse-failure') return true;
  if (warning.kind !== 'known-unsupported') return false;
  return warning.code === undefined
    ? SKIPPED_INCOME_SECTIONS.has(warning.section)
    : SKIPPED_INCOME_CODES.has(warning.code);
}

/**
 * Rows of the imported files that are not in the result although they may hold
 * income. Notes have `rowCount` 0, so they add nothing.
 */
export function countSkippedIncomeRows(
  warnings: readonly ImportWarning[],
): number {
  return warnings
    .filter(mayHoldIncome)
    .reduce((sum, warning) => sum + warning.rowCount, 0);
}

function buildSummary(args: {
  tradeResults: TradeResult[];
  dividendResults: DividendResult[];
  creditInterestResults: CreditInterestResult[];
  /** Merger income; its amounts are already in `dividendResults`. */
  flatRateIncome: FlatRateIncome[];
  otherCosts: EnrichedOtherCost[];
  year: number;
  lossDeduction: ApplyLossCarryForwardResult;
  carryInWarnings: CarryInWarning[];
}): TaxSummary {
  const totalProceedsPln = sumProceeds({ rows: args.tradeResults });
  const totalCostPln =
    sumCost({ rows: args.tradeResults }) +
    sumOtherCosts({ rows: args.otherCosts });
  const capitalGainPln = totalProceedsPln - totalCostPln;
  const capitalGainTaxPln = Math.max(capitalGainPln, 0) * TAX_RATE;

  const totalDividendsPln = sumDividendIncome({ rows: args.dividendResults });
  const totalWithholdingPln = sumWithholding({ rows: args.dividendResults });
  const totalDeductibleWithholdingPln = sumDeductibleWithholding({
    rows: args.dividendResults,
  });
  const totalCreditInterestPln = sumCreditInterestIncome({
    rows: args.creditInterestResults,
  });
  const totalCreditInterestForeignTaxPln = sumCreditInterestForeignTax({
    rows: args.creditInterestResults,
  });
  const totalDividendAddBackPln = sumDividendAddBack({
    rows: args.dividendResults,
  });
  const dividendTaxOwedPln =
    Math.max(totalDividendsPln * TAX_RATE - totalDeductibleWithholdingPln, 0) +
    totalDividendAddBackPln;

  const capitalGainAfterLcfPln = Math.max(
    Math.max(capitalGainPln, 0) - args.lossDeduction.deductedPln,
    0,
  );
  const capitalGainTaxPostLcfPln = capitalGainAfterLcfPln * TAX_RATE;

  return {
    year: args.year,
    totalProceedsPln,
    totalCostPln,
    capitalGainPln,
    capitalGainTaxPln,
    totalDividendsPln,
    totalWithholdingPln,
    totalDeductibleWithholdingPln,
    dividendTaxOwedPln,
    totalDividendAddBackPln,
    totalMergerIncomePln: sumMergerIncome({ rows: args.dividendResults }),
    totalCreditInterestPln,
    totalCreditInterestForeignTaxPln,
    capitalGainAfterLcfPln,
    capitalGainTaxPostLcfPln,
    missingRateCount:
      args.tradeResults.filter((r) => r.rateUnavailable).length +
      args.dividendResults.filter((r) => r.rateUnavailable).length +
      args.creditInterestResults.filter((r) => r.rateUnavailable).length +
      args.otherCosts.filter((r) => r.rateUnavailable).length,
    missingCostCount:
      args.tradeResults.filter((r) => r.costBasisMissing).length +
      args.flatRateIncome.filter((r) => r.costBasisMissing).length,
    inconsistentCarryInCount: args.carryInWarnings.filter(
      (w) => w.kind === 'carry-in-inconsistent',
    ).length,
    unassignedOverlapCount: args.carryInWarnings.filter(
      (w) => w.kind === 'account-unassigned' && w.overlap,
    ).length,
    unmatchedShortCoverCount: args.carryInWarnings.filter(
      (w) => w.kind === 'short-cover-unmatched',
    ).length,
    mergedShortCount: args.carryInWarnings.filter(
      (w) => w.kind === 'short-position-merger',
    ).length,
  };
}
