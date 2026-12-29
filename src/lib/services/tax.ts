import {
  isUnsupportedCurrency,
  NbpRateNotYetPublishedError,
} from '../../core/nbp.js';
import {
  calculateTaxes,
  countSkippedIncomeRows,
  type TaxCalculationResult,
} from '../../core/tax/calculator.js';
import { isIncentiveBuy } from '../../core/tax/incentive.js';
import { resolveSettlementDate } from '../../core/tax/settlement.js';
import { buildSymbolCountryMaps } from '../../core/tax/symbol-country.js';
import type { PreviousYearSession } from '../../core/tax/year-end.js';
import type {
  EnrichedCorporateAction,
  EnrichedCreditInterest,
  EnrichedTrade,
  TaxPeriod,
  Trade,
  TradeDateBasis,
} from '../../core/types.js';
import { INPUT_TABLES } from '../db-tables.js';
import {
  db,
  type CarryInPositionRecord,
  type CorporateActionRecord,
  type CreditInterestRecord,
  type DividendRecord,
  type OtherCostRecord,
  type PriorYearLossRecord,
  type SessionRecord,
  type SymbolCountryOverrideRecord,
  type TradeRecord,
  type TransactionFeeRecord,
  type WithholdingTaxRecord,
} from '../db.js';
import { createLogger } from '../state/logger.svelte.js';
import { enrichCarryInPositions } from './carry-in.js';
import {
  fetchRatesForSession,
  getFixingRate,
  getTradeSettlementFixingRate,
} from './rates.js';
import {
  InputsChangedError,
  previousYearFingerprint,
  readPreviousYearSessions,
  resolveCalculationOptions,
  updateSession,
} from './session.js';

const log = createLogger('tax');

/** Format a Date as YYYY-MM-DD for rate lookups */
function toDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${String(year)}-${month}-${day}`;
}

/**
 * Resolve NBP fixing rate for a given currency/date, logging any error before
 * returning a sentinel. Centralizes the `rateUnavailable` fallback so failures
 * show up in the console instead of silently producing 0 PLN.
 */
async function tryGetFixingRate(args: {
  currency: string;
  date: string;
  scope: string;
  useTradeSettlementDate?: boolean | undefined;
}): Promise<{ rate: number; date: string; table: string } | undefined> {
  try {
    const getRate = args.useTradeSettlementDate
      ? getTradeSettlementFixingRate
      : getFixingRate;
    const rate = await getRate({
      currency: args.currency,
      date: args.date,
    });
    return { rate: rate.rate, date: rate.date, table: rate.table };
  } catch (e) {
    if (e instanceof NbpRateNotYetPublishedError) {
      log.warn(
        `tryGetFixingRate(${args.scope}): NBP rate for ${args.currency} on ${e.date} is not yet published (event ${args.date}); recalculate later`,
      );
      return undefined;
    }
    const message = e instanceof Error ? e.message : String(e);
    log.warn(
      `tryGetFixingRate(${args.scope}): no rate for ${args.currency} on ${args.date}: ${message}`,
      e,
    );
    return undefined;
  }
}

type RateLookup = typeof tryGetFixingRate;

/** Everything a calculation reads, taken at one moment. */
interface SessionInputs {
  session: SessionRecord;
  trades: TradeRecord[];
  dividends: DividendRecord[];
  creditInterests: CreditInterestRecord[];
  withholdingTaxes: WithholdingTaxRecord[];
  transactionFees: TransactionFeeRecord[];
  corporateActions: CorporateActionRecord[];
  carryInPositions: CarryInPositionRecord[];
  priorLosses: PriorYearLossRecord[];
  overrides: SymbolCountryOverrideRecord[];
  otherCosts: OtherCostRecord[];
  previousYearSessions: PreviousYearSession[];
}

const inputTables = () => INPUT_TABLES.map((name) => db.table(name));

/**
 * Read a session with all its inputs. Must run inside a transaction over the
 * input tables, so that no write can fall between the reads. Only Dexie calls
 * may be awaited here: anything else would end the transaction.
 */
async function readInputs(args: {
  sessionId: string;
}): Promise<SessionInputs | undefined> {
  const { sessionId } = args;
  const session = await db.sessions.get(sessionId);
  if (!session) return undefined;

  const [
    trades,
    dividends,
    creditInterests,
    withholdingTaxes,
    transactionFees,
    corporateActions,
    carryInPositions,
    priorLosses,
    overrides,
    otherCosts,
    previousYearSessions,
  ] = await Promise.all([
    db.trades.where('sessionId').equals(sessionId).toArray(),
    db.dividends.where('sessionId').equals(sessionId).toArray(),
    db.creditInterests.where('sessionId').equals(sessionId).toArray(),
    db.withholdingTaxes.where('sessionId').equals(sessionId).toArray(),
    db.transactionFees.where('sessionId').equals(sessionId).toArray(),
    db.corporateActions.where('sessionId').equals(sessionId).toArray(),
    db.carryInPositions.where('sessionId').equals(sessionId).toArray(),
    db.priorLosses.where('sessionId').equals(sessionId).toArray(),
    db.symbolCountryOverrides.where('sessionId').equals(sessionId).toArray(),
    db.otherCosts.where('sessionId').equals(sessionId).toArray(),
    readPreviousYearSessions({ year: session.year }),
  ]);

  return {
    session,
    trades,
    dividends,
    creditInterests,
    withholdingTaxes,
    transactionFees,
    corporateActions,
    carryInPositions,
    priorLosses,
    overrides,
    otherCosts,
    previousYearSessions,
  };
}

/** The parts of the session row that the result depends on. */
function calculationSettings(session: SessionRecord) {
  return {
    year: session.year,
    options: resolveCalculationOptions({ session }),
    showDividendsInPitZg: session.showDividendsInPitZg ?? false,
    refundCreditClaimedPln: session.refundCreditClaimedPln,
    skippedRowCount: countSkippedIncomeRows(session.importWarnings ?? []),
  };
}

/**
 * Text that differs whenever the inputs do (dates become ISO strings). Session
 * fields that do not affect the result, such as timestamps, status and notice
 * flags, are left out: a calculation or a dismissed notice changes them too.
 */
function fingerprint(inputs: SessionInputs): string {
  const { session, ...rows } = inputs;
  return JSON.stringify([calculationSettings(session), rows]);
}

/**
 * Convert the trades at the NBP rates and tax dates of the session's basis:
 *
 * - `settlement`: ownership passes, and so income and cost arise, when the trade
 *   settles (art. 17 ust. 1ab pkt 1, art. 11a ust. 1-2 updof; KIS 716620, KIS
 *   351.2024). That date decides the rate and the tax year. Shares from RSU /
 *   ESPP plans are not bought on a market and keep their own date.
 * - `trade`: the trade day decides both.
 * - `settlement-rate-only`: trade day for the year, estimated T+2 for the rate;
 *   kept for sessions that had the switch from before v18.
 */
async function enrichTrades(args: {
  trades: readonly Trade[];
  basis: TradeDateBasis;
  getRate: RateLookup;
}): Promise<EnrichedTrade[]> {
  const { trades, basis, getRate } = args;
  const useTradeSettlementDate = basis === 'settlement-rate-only';
  return Promise.all(
    trades.map(async (trade) => {
      const settlement =
        basis === 'settlement' && !isIncentiveBuy(trade)
          ? resolveSettlementDate({ trade })
          : undefined;
      const dateStr = toDateString(settlement?.date ?? trade.datetime);
      const rate = await getRate({
        currency: trade.currency,
        date: dateStr,
        scope: 'trade',
        useTradeSettlementDate,
      });
      const comRate = await getRate({
        currency: trade.commissionCurrency,
        date: dateStr,
        scope: 'trade.commission',
        useTradeSettlementDate,
      });
      // Income taxed at vest is valued at the vest-date rate even when the
      // trade itself uses the settlement-date rate.
      const needsIncomeRate = useTradeSettlementDate && isIncentiveBuy(trade);
      const incomeRate = needsIncomeRate
        ? await getRate({
            currency: trade.currency,
            date: dateStr,
            scope: 'trade.incentive',
          })
        : undefined;
      // Foreign tax on the sale: art. 11a ust. 3, D-1 of the payment date
      // (default: the date the sell's own rate uses).
      const hasForeignTax =
        trade.type === 'sell' && (trade.foreignTax ?? 0) > 0;
      const foreignTaxRate =
        hasForeignTax && trade.foreignTaxDate
          ? await getRate({
              currency: trade.currency,
              date: toDateString(trade.foreignTaxDate),
              scope: 'trade.foreignTax',
            })
          : rate;
      // A missing rate becomes 0 here; rateUnavailable propagates through
      // FIFO lots to every sell that consumes them (capital-gains.ts).
      return {
        ...trade,
        exchangeRate: rate?.rate ?? 0,
        commissionExchangeRate: comRate?.rate ?? 0,
        ...(incomeRate ? { incomeExchangeRate: incomeRate.rate } : {}),
        ...(needsIncomeRate && !incomeRate
          ? { incomeRateUnavailable: true }
          : {}),
        ...(hasForeignTax
          ? { foreignTaxExchangeRate: foreignTaxRate?.rate ?? 0 }
          : {}),
        ...(settlement
          ? {
              taxDate: settlement.date,
              ...(settlement.estimated ? { taxDateEstimated: true } : {}),
            }
          : {}),
        rateUnavailable:
          rate === undefined ||
          comRate === undefined ||
          (hasForeignTax && foreignTaxRate === undefined),
      };
    }),
  );
}

/** Add the D-1 NBP rate of `date` to a row; a missing one becomes 0. */
async function withFixingRate<T extends { currency: string }>(args: {
  row: T;
  date: Date;
  scope: string;
  getRate: RateLookup;
}): Promise<
  T & { exchangeRate: number; fxDate: string; rateUnavailable: boolean }
> {
  const rate = await args.getRate({
    currency: args.row.currency,
    date: toDateString(args.date),
    scope: args.scope,
  });
  return {
    ...args.row,
    exchangeRate: rate?.rate ?? 0,
    fxDate: rate?.date ?? '',
    rateUnavailable: rate === undefined,
  };
}

/**
 * Add the rate of a merger's cash. The value of the new shares is stated in the
 * same currency. An amount without a currency cannot be converted: it counts as
 * a missing rate, so the form is a draft instead of showing no income.
 */
async function enrichCorporateAction(args: {
  action: CorporateActionRecord;
  getRate: RateLookup;
}): Promise<EnrichedCorporateAction> {
  const { action, getRate } = args;
  const hasAmount =
    (action.cashPerShare ?? 0) > 0 || (action.newSharesValue ?? 0) > 0;
  if (!hasAmount) {
    return { ...action, cashExchangeRate: 0, cashRateUnavailable: false };
  }
  const rate = action.cashCurrency
    ? await getRate({
        currency: action.cashCurrency,
        date: toDateString(action.datetime),
        scope: 'corporateAction',
      })
    : undefined;
  return {
    ...action,
    cashExchangeRate: rate?.rate ?? 0,
    cashRateUnavailable: rate === undefined,
  };
}

/** Symbols whose country the user has not set for one purpose. */
function withoutOverride(args: {
  symbols: ReadonlySet<string>;
  overrides: readonly SymbolCountryOverrideRecord[];
  purpose: 'dividends' | 'gains';
}): Set<string> {
  const overridden = new Set(
    args.overrides
      .filter((o) => ['both', args.purpose].includes(o.scope ?? 'both'))
      .map((o) => o.symbol),
  );
  return new Set([...args.symbols].filter((s) => !overridden.has(s)));
}

/** Fetch the rates and calculate. Writes nothing but the rate cache. */
async function calculate(inputs: SessionInputs): Promise<TaxCalculationResult> {
  const { session, trades, dividends, overrides, transactionFees } = inputs;
  const settings = calculationSettings(session);
  log.debug('calculateSessionTaxes: loaded', {
    trades: trades.length,
    dividends: dividends.length,
    creditInterests: inputs.creditInterests.length,
    withholdingTaxes: inputs.withholdingTaxes.length,
    transactionFees: transactionFees.length,
    corporateActions: inputs.corporateActions.length,
    carryInPositions: inputs.carryInPositions.length,
    priorLosses: inputs.priorLosses.length,
    otherCosts: inputs.otherCosts.length,
  });

  const countryMaps = buildSymbolCountryMaps({ trades, dividends, overrides });

  log.info('calculateSessionTaxes: prefetching NBP rates');
  const ratesStart = performance.now();
  try {
    await fetchRatesForSession({ sessionId: session.id });
  } catch (e) {
    // Prefetch is an optimisation; per-row lookups below retry.
    log.warn('calculateSessionTaxes: NBP prefetch failed', e);
  }
  log.debug(
    `calculateSessionTaxes: NBP prefetch done in ${String(Math.round(performance.now() - ratesStart))}ms`,
  );

  const tableBCurrencies = new Set<string>();
  const unsupportedCurrencies = new Set<string>();
  const getRate: RateLookup = async (args) => {
    if (isUnsupportedCurrency(args.currency)) {
      unsupportedCurrencies.add(args.currency.toUpperCase());
      return undefined;
    }
    const rate = await tryGetFixingRate(args);
    // NBP table numbers name their table, e.g. 011/B/NBP/2025.
    if (rate?.table.includes('/B/')) {
      tableBCurrencies.add(args.currency.toUpperCase());
    }
    return rate;
  };

  const enrichedTrades = await enrichTrades({
    trades,
    basis: settings.options.tradeDateBasis,
    getRate,
  });
  const enrichedDividends = await Promise.all(
    dividends.map((row) =>
      withFixingRate({ row, date: row.date, scope: 'dividend', getRate }),
    ),
  );
  const enrichedCreditInterests: (EnrichedCreditInterest & {
    fxDate: string;
  })[] = await Promise.all(
    inputs.creditInterests.map((row) =>
      withFixingRate({ row, date: row.date, scope: 'creditInterest', getRate }),
    ),
  );
  const enrichedWithholding = await Promise.all(
    inputs.withholdingTaxes.map((row) =>
      withFixingRate({ row, date: row.date, scope: 'withholding', getRate }),
    ),
  );
  const enrichedFees = await Promise.all(
    transactionFees.map((row) =>
      withFixingRate({
        row,
        date: row.datetime,
        scope: 'transactionFee',
        getRate,
      }),
    ),
  );
  const enrichedOtherCosts = await Promise.all(
    inputs.otherCosts.map((row) =>
      withFixingRate({ row, date: row.date, scope: 'otherCost', getRate }),
    ),
  );
  // Carry-in acquisition costs in PLN (art. 23 ust. 1 pkt 38 with art. 30b
  // ust. 2 pkt 1: deducted in the year of sale; art. 11a ust. 2: NBP rate
  // before the acquisition date)
  const enrichedCarryIns = await enrichCarryInPositions({
    positions: inputs.carryInPositions,
    getRate: async ({ currency, date }) =>
      (
        await getRate({
          currency,
          date: toDateString(date),
          scope: 'carryIn',
        })
      )?.rate,
  });
  const enrichedCorporateActions = await Promise.all(
    inputs.corporateActions.map((action) =>
      enrichCorporateAction({ action, getRate }),
    ),
  );

  const taxPeriod: TaxPeriod = {
    year: session.year,
    from: new Date(session.year, 0, 1),
    to: new Date(session.year, 11, 31),
  };

  log.info('calculateSessionTaxes: running calculator', {
    enrichedTrades: enrichedTrades.length,
    enrichedDividends: enrichedDividends.length,
    priorLosses: inputs.priorLosses.length,
  });
  try {
    return calculateTaxes({
      trades: enrichedTrades,
      dividends: enrichedDividends,
      transactionFees: enrichedFees,
      otherCosts: enrichedOtherCosts,
      creditInterests: enrichedCreditInterests,
      withholdingTaxes: enrichedWithholding,
      corporateActions: enrichedCorporateActions,
      carryInPositions: enrichedCarryIns,
      // Each loss tracks its own residual via `alreadyDeductedPln` (art. 9
      // ust. 3 updof).
      priorLosses: inputs.priorLosses.map((p) => ({
        year: p.year,
        totalLossPln: p.totalLossPln,
        alreadyDeductedPln: p.alreadyDeductedPln,
        method: p.method,
        oneOffUsed: p.oneOffUsed,
      })),
      taxPeriod,
      symbolCountryMap: countryMaps.gains,
      dividendSymbolCountryMap: countryMaps.dividends,
      adrCountryConflicts: withoutOverride({
        symbols: countryMaps.adrConflicts,
        overrides,
        purpose: 'dividends',
      }),
      isinCountryConflicts: {
        gains: withoutOverride({
          symbols: countryMaps.isinConflicts,
          overrides,
          purpose: 'gains',
        }),
        dividends: withoutOverride({
          symbols: countryMaps.isinConflicts,
          overrides,
          purpose: 'dividends',
        }),
      },
      showDividendsInPitZg: settings.showDividendsInPitZg,
      options: settings.options,
      previousYearSessions: inputs.previousYearSessions,
      refundCreditClaimedPln: settings.refundCreditClaimedPln,
      skippedRowCount: settings.skippedRowCount,
      tableBCurrencies,
      unsupportedCurrencies,
    });
  } catch (e) {
    log.error('calculateSessionTaxes: calculator threw', e);
    throw e;
  }
}

/**
 * Store a result if its inputs are still current. One transaction reads them
 * again and writes, so no edit can come in between; when they differ, nothing
 * is written and the current ones are returned (absent = session deleted).
 */
async function storeIfCurrent(args: {
  inputs: SessionInputs;
  result: TaxCalculationResult;
}): Promise<{ stored: boolean; current: SessionInputs | undefined }> {
  const { result } = args;
  const sessionId = args.inputs.session.id;
  const expected = fingerprint(args.inputs);
  return db.transaction(
    'rw',
    [
      ...inputTables(),
      db.tradeResults,
      db.dividendResults,
      db.creditInterestResults,
      db.taxSummaries,
    ],
    async () => {
      const current = await readInputs({ sessionId });
      if (!current || fingerprint(current) !== expected) {
        return { stored: false, current };
      }

      // Clear previous results
      await Promise.all([
        db.tradeResults.where('sessionId').equals(sessionId).delete(),
        db.dividendResults.where('sessionId').equals(sessionId).delete(),
        db.creditInterestResults.where('sessionId').equals(sessionId).delete(),
        db.taxSummaries.delete(sessionId),
      ]);

      // Store new results
      await db.tradeResults.bulkAdd(
        result.trades.map((t) => ({ ...t, sessionId })),
      );
      await db.dividendResults.bulkAdd(
        result.dividends.map((d) => ({ ...d, sessionId })),
      );
      await db.creditInterestResults.bulkAdd(
        result.creditInterests.map((row) => ({ ...row, sessionId })),
      );
      // `summary` carries the options used and the notices.
      await db.taxSummaries.put({
        sessionId,
        ...result.summary,
        pit38: result.pit38,
        pitZg: result.pitZg,
        lossDeduction: result.lossDeduction,
        carryInWarnings: result.carryInWarnings,
        previousYear: previousYearFingerprint(current.previousYearSessions),
      });

      await updateSession({
        id: sessionId,
        changes: { status: 'calculated', calculatedAt: new Date() },
      });
      return { stored: true, current };
    },
  );
}

/**
 * Run the tax calculation for a session and persist the results.
 *
 * Fetching NBP rates takes time, and the user can edit the session meanwhile. A
 * result is stored only for the inputs it was made from: when they changed, it
 * is calculated once more, and after a second change (or when the session is
 * gone) nothing is stored and `InputsChangedError` is thrown.
 */
export async function calculateSessionTaxes(args: {
  sessionId: string;
}): Promise<TaxCalculationResult> {
  const startedAt = performance.now();
  log.info('calculateSessionTaxes:start', { sessionId: args.sessionId });

  const inputs = await db.transaction('r', inputTables(), () =>
    readInputs(args),
  );
  if (!inputs) {
    log.error('calculateSessionTaxes: session not found', args.sessionId);
    throw new Error(`Session ${args.sessionId} not found`);
  }

  let result = await calculate(inputs);
  let outcome = await storeIfCurrent({ inputs, result });
  if (!outcome.stored && outcome.current) {
    log.info('calculateSessionTaxes: inputs changed, calculating again');
    result = await calculate(outcome.current);
    outcome = await storeIfCurrent({ inputs: outcome.current, result });
  }
  if (!outcome.stored) {
    log.warn('calculateSessionTaxes: inputs changed again, nothing stored');
    throw new InputsChangedError();
  }

  log.info(
    `calculateSessionTaxes:done in ${String(Math.round(performance.now() - startedAt))}ms`,
  );
  return result;
}
