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
import { buildPitZg } from './pit-zg.js';
import {
  buildPit38,
  computeLossDeduction,
  creditLimitIncome,
} from './pit38.js';
import { roundToGrosz } from './rounding.js';
import { resolveSettlementDate } from './settlement.js';
import {
  findMissingPreviousDecember,
  findYearEndProblems,
  type PreviousYearSession,
} from './year-end.js';

export interface CalculateTaxesArgs {
  trades: EnrichedTrade[];
  dividends: EnrichedRawDividend[];
  transactionFees?: EnrichedTransactionFee[] | undefined;
  /**
   * Costs of securities sold in the tax period (poz. 23), whenever paid; those
   * paid after it are left out.
   */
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
  /** Currencies converted at weekly NBP table B rates (art. 11a updof). */
  tableBCurrencies?: ReadonlySet<string> | undefined;
  /** Currencies in the session that kloPIT refuses to convert. */
  unsupportedCurrencies?: ReadonlySet<string> | undefined;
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
  const yearEndArgs = {
    trades,
    year: taxPeriod.year,
    options,
    previousYearSessions: args.previousYearSessions ?? [],
  };
  const yearEnd = findYearEndProblems(yearEndArgs);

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
    // A contradicted answer is reported with both answers offered, so the notice
    // about following it would only repeat the rows.
    onNotice: (notice) => {
      const repeated =
        notice.code === 'boundary-sales-excluded' ||
        notice.code === 'boundary-sales-counted';
      if (!repeated || !hasContradiction(yearEnd.notices)) onNotice(notice);
    },
    onFlatRateIncome: (income) => flatRateIncome.push(income),
    boundarySales: yearEnd.boundarySales,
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
    ...yearEnd.notices,
    findMissingPreviousDecember(yearEndArgs),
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
  if (args.tableBCurrencies?.size) {
    onNotice({
      code: 'nbp-table-b',
      severity: 'info',
      count: args.tableBCurrencies.size,
      symbols: [...args.tableBCurrencies].toSorted(),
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
  // Rows left out of the result, e.g. costs of another year, do not count.
  if (args.unsupportedCurrencies?.size && summary.missingRateCount > 0) {
    onNotice({
      code: 'currency-unsupported',
      severity: 'draft',
      count: args.unsupportedCurrencies.size,
      symbols: [...args.unsupportedCurrencies].toSorted(),
    });
  }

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

/** Whether the user's answer contradicts the session for the year before. */
function hasContradiction(notices: readonly CalculationNotice[]): boolean {
  return notices.some(
    ({ code }) =>
      code === 'basis-switch-gap' || code === 'boundary-sales-doubled',
  );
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
 * Other costs of the securities sold in the tax period (interest: art. 23 ust.
 * 1 pkt 38b updof; fees: KIS 716620). By that ruling a fee for instruments not
 * sold yet becomes a cost only once they are sold. Entering a cost in a session
 * states that it belongs to the sales of that year, so it counts there even if
 * it was paid in an earlier year, at the rate of its own payment date (art. 11a
 * ust. 2). Not counted, each with a notice: a cost paid after the year, and any
 * cost in a year without a sale, where it would only create a loss.
 */
function deductibleOtherCosts(args: {
  otherCosts: readonly EnrichedOtherCost[];
  trades: readonly TradeResult[];
  taxPeriod: TaxPeriod;
  onNotice: (notice: CalculationNotice) => void;
}): EnrichedOtherCost[] {
  const isLate = (cost: EnrichedOtherCost) =>
    cost.date.getFullYear() > args.taxPeriod.year;
  const rows = args.otherCosts.filter((cost) => !isLate(cost));
  const leaveOut = (
    code: 'other-costs-after-year' | 'other-costs-without-sales',
    costs: readonly EnrichedOtherCost[],
  ) => {
    if (costs.length === 0) return;
    args.onNotice(
      buildNotice({
        code,
        severity: 'info',
        details: costs.map((cost) => ({
          date: cost.date,
          amount: cost.amount,
          currency: cost.currency,
          amountPln: cost.amount * cost.exchangeRate,
        })),
      }),
    );
  };
  leaveOut('other-costs-after-year', args.otherCosts.filter(isLate));
  if (args.trades.some((t) => t.type === 'sell')) return rows;
  leaveOut('other-costs-without-sales', rows);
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
    domesticMergerIncomePln: sumMergerIncome({
      rows: args.dividendResults.filter((row) => row.isDomestic),
    }),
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
