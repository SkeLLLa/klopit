import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import type {
  CalculationNotice,
  NoticeCode,
  ShortBorrowFees,
  TradeDateBasis,
} from '../src/core/types.js';
import type { SessionRecord, TradeRecord } from '../src/lib/db.js';
import { fakeNbp } from './helpers/fake-nbp.js';

(globalThis as unknown as { $state: <T>(value: T) => T }).$state = (value) =>
  value;

const [
  { db },
  { calculateSessionTaxes },
  { clearRateCache },
  {
    assignBoundarySales,
    createSession,
    deleteSession,
    InputsChangedError,
    isStoredResultStale,
    updateSession,
  },
  { loggerState },
] = await Promise.all([
  import('../src/lib/db.js'),
  import('../src/lib/services/tax.js'),
  import('../src/lib/services/rates.js'),
  import('../src/lib/services/session.js'),
  import('../src/lib/state/logger.svelte.js'),
]);

async function seedCarryInSession(args: {
  carryIn: Record<string, unknown>;
}): Promise<string> {
  const session = await createSession({ year: 2024 });
  // PLN sell so the only FX lookup is the carry-in cost.
  await db.trades.add({
    sessionId: session.id,
    symbol: 'AAPL',
    currency: 'PLN',
    datetime: new Date(2024, 2, 1, 10, 0, 0),
    quantity: 10,
    price: 800,
    proceeds: 8000,
    commission: 0,
    commissionCurrency: 'PLN',
    type: 'sell',
  });
  await db.carryInPositions.add({
    sessionId: session.id,
    symbol: 'AAPL',
    quantity: 10,
    year: 2023,
    ...args.carryIn,
  });
  return session.id;
}

async function seedIncentiveSession(settlement: boolean) {
  mock.timers.enable({
    apis: ['Date'],
    now: new Date('2026-10-14T08:00:00Z'),
  });
  const session = await createSession({ year: 2026 });
  await updateSession({
    id: session.id,
    changes: { tradeDateBasis: settlement ? 'settlement-rate-only' : 'trade' },
  });
  const trade = {
    sessionId: session.id,
    symbol: 'ACME',
    currency: 'USD',
    quantity: 1,
    commission: 0,
    commissionCurrency: 'USD',
  };
  // Vest Thu 10-01: T+2 settlement rate is Fri 10-02's, vest rate 10-01's.
  await db.trades.add({
    ...trade,
    datetime: new Date(2026, 9, 1, 10, 0, 0),
    price: 10,
    proceeds: 0,
    type: 'buy',
    source: 'rsu',
    incentive: { regime: 'taxed-at-acquisition', fmvPerShare: 50 },
  });
  // Sell Thu 10-08: settlement rate of 10-09, trade-date rate of 10-07.
  await db.trades.add({
    ...trade,
    datetime: new Date(2026, 9, 8, 10, 0, 0),
    price: 0,
    proceeds: 120,
    type: 'sell',
  });
  return session.id;
}

async function runIncentiveSession(id: string, rates: Record<string, number>) {
  mock.method(globalThis, 'fetch', fakeNbp({ today: '2026-10-14', rates }));
  await calculateSessionTaxes({ sessionId: id });
  const rows = await db.tradeResults.where('sessionId').equals(id).toArray();
  const sell = rows.find((r) => r.type === 'sell');
  assert.ok(sell);
  return {
    sell,
    summary: await db.taxSummaries.get(id),
  };
}

void describe('tax service', () => {
  afterEach(async () => {
    mock.restoreAll();
    loggerState.setLevel('error');
    await clearRateCache();
    await db.sessions.clear();
    await db.trades.clear();
    await db.tradeResults.clear();
    await db.taxSummaries.clear();
    await db.carryInPositions.clear();
  });

  void it('logs settlement-date rate misses with the settlement reference date', async () => {
    const session = await createSession({ year: 2025 });
    await updateSession({
      id: session.id,
      changes: { tradeDateBasis: 'settlement-rate-only' },
    });
    await db.trades.add({
      sessionId: session.id,
      symbol: 'AAPL',
      currency: 'USD',
      datetime: new Date(2025, 0, 3, 10, 0, 0),
      quantity: 1,
      price: 100,
      proceeds: 0,
      commission: 0,
      commissionCurrency: 'PLN',
      type: 'buy',
    });
    mock.method(globalThis, 'fetch', async () => {
      return new Response(
        JSON.stringify({
          table: 'A',
          currency: 'dolar amerykanski',
          code: 'USD',
          rates: [],
        }),
        {
          headers: { 'content-type': 'application/json' },
          status: 200,
        },
      );
    });
    const warnings: unknown[][] = [];
    mock.method(console, 'warn', (...args: unknown[]) => {
      warnings.push(args);
    });
    loggerState.setLevel('warn');

    await calculateSessionTaxes({ sessionId: session.id });

    const taxRateMissWarnings = warnings.filter(
      (args) =>
        args[0] === '[tax]' &&
        typeof args[1] === 'string' &&
        args[1].startsWith('tryGetFixingRate(trade):'),
    );
    assert.ok(
      taxRateMissWarnings.some(
        (args) =>
          typeof args[1] === 'string' && args[1].includes('before 2025-01-07'),
      ),
      `expected settlement reference date in tax warning, got ${JSON.stringify(
        taxRateMissWarnings.map((args) => args.map(String)),
      )}`,
    );
  });

  void it('converts a USD carry-in cost at the NBP rate from the day before acquisition', async () => {
    const sessionId = await seedCarryInSession({
      carryIn: {
        acquisitionDate: new Date(2023, 4, 10),
        costBasis: 1500,
        currency: 'USD',
        costBasisSource: 'user',
      },
    });
    mock.method(globalThis, 'fetch', async () => {
      return new Response(
        JSON.stringify({
          table: 'A',
          currency: 'dolar amerykanski',
          code: 'USD',
          rates: [
            { no: '089/A/NBP/2023', effectiveDate: '2023-05-09', mid: 4.2 },
          ],
        }),
        { headers: { 'content-type': 'application/json' }, status: 200 },
      );
    });

    await calculateSessionTaxes({ sessionId });

    const results = await db.tradeResults
      .where('sessionId')
      .equals(sessionId)
      .toArray();
    assert.equal(results.length, 1);
    assert.ok(Math.abs(results[0].costPln - 1500 * 4.2) < 1e-9);
    assert.equal(results[0].costBasisMissing, undefined);
  });

  void it('uses costBasisPln without an FX lookup', async () => {
    const sessionId = await seedCarryInSession({
      carryIn: {
        acquisitionDate: new Date(2023, 4, 10),
        costBasis: 1500,
        currency: 'USD',
        costBasisPln: 6000,
        costBasisSource: 'user',
      },
    });
    const fetchMock = mock.method(globalThis, 'fetch', async () => {
      throw new Error('fetch must not be called');
    });

    await calculateSessionTaxes({ sessionId });

    assert.equal(fetchMock.mock.callCount(), 0);
    const results = await db.tradeResults
      .where('sessionId')
      .equals(sessionId)
      .toArray();
    assert.equal(results[0].costPln, 6000);
  });

  void it('keeps the previous results when a recalculation throws', async () => {
    const sessionId = await seedCarryInSession({
      carryIn: {
        acquisitionDate: new Date(2023, 4, 10),
        costBasis: 1500,
        currency: 'USD',
        costBasisPln: 6000,
        costBasisSource: 'user',
      },
    });
    await calculateSessionTaxes({ sessionId });
    const before = await db.taxSummaries.get(sessionId);
    const calculatedAt = (await db.sessions.get(sessionId))?.calculatedAt;
    assert.ok(before);
    assert.ok(calculatedAt);

    mock.method(db.taxSummaries, 'put', () => {
      throw new Error('injected failure');
    });
    await assert.rejects(
      calculateSessionTaxes({ sessionId }),
      /injected failure/,
    );
    mock.restoreAll();

    assert.deepEqual(await db.taxSummaries.get(sessionId), before);
    const session = await db.sessions.get(sessionId);
    assert.equal(session?.status, 'calculated');
    assert.deepEqual(session.calculatedAt, calculatedAt);
    assert.equal(
      await db.tradeResults.where('sessionId').equals(sessionId).count(),
      1,
    );
  });

  void it('flags a sell from a carry-in without cost', async () => {
    const sessionId = await seedCarryInSession({ carryIn: {} });
    await calculateSessionTaxes({ sessionId });
    const results = await db.tradeResults
      .where('sessionId')
      .equals(sessionId)
      .toArray();
    assert.equal(results[0].costPln, 0);
    assert.equal(results[0].costBasisMissing, true);
    const summary = await db.taxSummaries.get(sessionId);
    assert.equal(summary?.missingCostCount, 1);
  });
});

void describe('tax service near "today" (NBP publication)', () => {
  // Wed 2026-10-14, 10:00 Warsaw: today's NBP table is not published yet.
  const TODAY = '2026-10-14';

  afterEach(async () => {
    mock.timers.reset();
    mock.restoreAll();
    loggerState.setLevel('error');
    await clearRateCache();
    await db.sessions.clear();
    await db.trades.clear();
    await db.tradeResults.clear();
    await db.taxSummaries.clear();
  });

  void it('calculateSessionTaxes completes when NBP returns 400 for future dates', async () => {
    mock.timers.enable({
      apis: ['Date'],
      now: new Date('2026-10-14T08:00:00Z'),
    });
    const session = await createSession({ year: 2026 });
    await updateSession({
      id: session.id,
      changes: { tradeDateBasis: 'settlement-rate-only' },
    });
    const trade = {
      sessionId: session.id,
      symbol: 'AAPL',
      currency: 'USD',
      quantity: 1,
      price: 100,
      commission: 0,
      commissionCurrency: 'USD',
    };
    // Buy: T+2 = Mon 10-05 -> rate of Fri 10-02 (published).
    await db.trades.add({
      ...trade,
      datetime: new Date(2026, 9, 1, 10, 0, 0),
      proceeds: 0,
      type: 'buy',
    });
    // Sell yesterday: T+2 = Thu 10-15 -> needs today's (unpublished) table.
    await db.trades.add({
      ...trade,
      datetime: new Date(2026, 9, 13, 10, 0, 0),
      proceeds: 120,
      type: 'sell',
    });
    const requests: string[] = [];
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({
        today: TODAY,
        rates: { '2026-10-02': 3.9, '2026-10-12': 4.0, '2026-10-13': 4.05 },
        requests,
      }),
    );

    await calculateSessionTaxes({ sessionId: session.id });

    for (const url of requests) {
      const dates = url.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
      assert.ok(dates[dates.length - 1] <= TODAY, `past today: ${url}`);
    }
    const rows = await db.tradeResults
      .where('sessionId')
      .equals(session.id)
      .toArray();
    const buy = rows.find((r) => r.type === 'buy');
    const sell = rows.find((r) => r.type === 'sell');
    assert.equal(buy?.rateUnavailable, false);
    assert.equal(buy.exchangeRate, 3.9);
    // Not walked back to the 10-13 rate: flagged instead.
    assert.equal(sell?.rateUnavailable, true);
    assert.equal(sell.exchangeRate, 0);
    const summary = await db.taxSummaries.get(session.id);
    assert.equal(summary?.missingRateCount, 1);
  });

  void describe('incentive vest-date income rate', () => {
    void it('uses the vest-date rate for the taxed income when available', async () => {
      const id = await seedIncentiveSession(true);
      const { sell, summary } = await runIncentiveSession(id, {
        '2026-09-30': 3.8,
        '2026-10-02': 3.9,
        '2026-10-09': 4.0,
      });
      // 10 * 3.9 paid + (50 - 10) * 3.8 taxed income
      assert.equal(sell.rateUnavailable, false);
      assert.ok(Math.abs(sell.costPln - 191) < 1e-9);
      assert.equal(summary?.missingRateCount, 0);
    });

    void it('flags a draft instead of falling back when the vest-date rate is missing', async () => {
      const id = await seedIncentiveSession(true);
      // Settlement rate (10-02) exists; nothing at or before the vest date.
      const { sell, summary } = await runIncentiveSession(id, {
        '2026-10-02': 3.9,
        '2026-10-09': 4.0,
      });
      assert.equal(sell.rateUnavailable, true);
      assert.ok((summary?.missingRateCount ?? 0) > 0);
    });

    void it('without settlement-date rates the trade rate is the vest rate', async () => {
      const id = await seedIncentiveSession(false);
      const { sell, summary } = await runIncentiveSession(id, {
        '2026-09-30': 3.8,
        '2026-10-07': 4.0,
      });
      // (10 + 40) * 3.8
      assert.equal(sell.rateUnavailable, false);
      assert.ok(Math.abs(sell.costPln - 190) < 1e-9);
      assert.equal(summary?.missingRateCount, 0);
    });
  });

  void it('marks the summary complete when every rate is available', async () => {
    mock.timers.enable({
      apis: ['Date'],
      now: new Date('2026-10-14T08:00:00Z'),
    });
    const session = await createSession({ year: 2026 });
    await db.trades.add({
      sessionId: session.id,
      symbol: 'AAPL',
      currency: 'USD',
      datetime: new Date(2026, 9, 13, 10, 0, 0),
      quantity: 1,
      price: 100,
      proceeds: 0,
      commission: 0,
      commissionCurrency: 'USD',
      type: 'buy',
    });
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({ today: TODAY, rates: { '2026-10-12': 4.0 } }),
    );

    await calculateSessionTaxes({ sessionId: session.id });

    const summary = await db.taxSummaries.get(session.id);
    assert.equal(summary?.missingRateCount, 0);
  });
});

void describe('tax service: manual dividend with withholding (plan 14)', () => {
  afterEach(async () => {
    mock.restoreAll();
    await clearRateCache();
    await Promise.all([
      db.sessions.clear(),
      db.dividends.clear(),
      db.withholdingTaxes.clear(),
      db.symbolCountryOverrides.clear(),
      db.dividendResults.clear(),
      db.taxSummaries.clear(),
    ]);
  });

  void it('credits the entered withholding at the treaty cap, with no fallback warnings', async () => {
    const { saveDividend } = await import('../src/lib/services/data.js');
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({
        today: '2026-10-14',
        rates: { '2024-03-14': 4.0, '2024-03-15': 4.2 },
      }),
    );
    const session = await createSession({ year: 2024 });
    await saveDividend({
      sessionId: session.id,
      dividend: {
        symbol: 'XYZ',
        currency: 'USD',
        date: new Date(2024, 2, 15),
        amount: 100,
      },
      withholding: 15,
      country: 'US',
    });
    await calculateSessionTaxes({ sessionId: session.id });
    const rows = await db.dividendResults
      .where('sessionId')
      .equals(session.id)
      .toArray();
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.equal(row.withholdingTaxOriginal, 15);
    assert.equal(row.country, 'US');
    assert.equal(row.creditCapRate, 0.15);
    assert.ok(Math.abs(row.deductibleWithholdingPln - 60) < 0.01);
    const kinds = new Set((row.warnings ?? []).map((w) => w.kind));
    assert.ok(!kinds.has('wht-matched-by-symbol'));
    assert.ok(!kinds.has('unknown-country'));
    const summary = await db.taxSummaries.get(session.id);
    assert.ok((summary?.totalDeductibleWithholdingPln ?? 0) > 0);
  });
});

/** Reset what the tests below use: every table and every mock. */
async function resetAll(): Promise<void> {
  mock.timers.reset();
  mock.restoreAll();
  await Promise.all(db.tables.map((table) => table.clear()));
}

function useToday(today: string): void {
  mock.timers.enable({
    apis: ['Date'],
    now: new Date(`${today}T12:00:00Z`),
  });
}

function useNbp(today: string, rates: Record<string, number>): void {
  mock.method(globalThis, 'fetch', fakeNbp({ today, rates }));
}

async function noticesOf(sessionId: string): Promise<CalculationNotice[]> {
  return (await db.taxSummaries.get(sessionId))?.notices ?? [];
}

async function codesOf(sessionId: string): Promise<NoticeCode[]> {
  return (await noticesOf(sessionId)).map((n) => n.code);
}

const findNotice = async (id: string, code: NoticeCode) =>
  (await noticesOf(id)).find((n) => n.code === code);

function saleOf(args: {
  sessionId: string;
  datetime: Date;
  proceeds?: number;
}): TradeRecord {
  return {
    sessionId: args.sessionId,
    symbol: 'AAPL',
    isin: 'US0378331005',
    currency: 'USD',
    datetime: args.datetime,
    quantity: 10,
    price: 100,
    proceeds: args.proceeds ?? 1000,
    commission: 0,
    commissionCurrency: 'USD',
    type: 'sell',
  };
}

/** Ten shares bought for PLN 100 in 2023 and sold for USD 1,000. */
async function seedSale(args: {
  year: number;
  datetime: Date;
  changes?: Parameters<typeof updateSession>[0]['changes'];
}): Promise<string> {
  const { id } = await createSession({ year: args.year });
  if (args.changes) await updateSession({ id, changes: args.changes });
  await db.trades.add(saleOf({ sessionId: id, datetime: args.datetime }));
  await db.carryInPositions.add({
    sessionId: id,
    symbol: 'AAPL',
    isin: 'US0378331005',
    quantity: 10,
    year: 2023,
    costBasisPln: 100,
    costBasisSource: 'user',
  });
  return id;
}

/** A 2026 session with one sale on 12 March. */
const seedMarchSale = () =>
  seedSale({ year: 2026, datetime: new Date(2026, 2, 12) });

/** TWD is only in the weekly table B; USD is in table A. */
function useBothTables(): void {
  mock.method(
    globalThis,
    'fetch',
    fakeNbp({
      today: '2026-10-14',
      rates: { '2025-03-18': 3.9, '2025-03-19': 3.8 },
      ratesOf: { TWD: {} },
      ratesB: {
        TWD: {
          '2023-05-10': 0.135,
          '2025-03-12': 0.1168,
          '2025-03-19': 0.1164,
        },
      },
    }),
  );
}

async function calculateDividend(currency: string): Promise<string> {
  const { id } = await createSession({ year: 2025 });
  await db.dividends.add({
    sessionId: id,
    symbol: 'XYZ',
    currency,
    date: new Date(2025, 2, 20),
    amount: 1000,
    withholdingTax: 0,
  });
  await calculateSessionTaxes({ sessionId: id });
  return id;
}

void describe('tax service: NBP table B currencies (art. 11a updof)', () => {
  afterEach(resetAll);

  void it('converts at the last weekly table and says so', async () => {
    useBothTables();
    const id = await calculateDividend('TWD');

    const [row] = await db.dividendResults
      .where('sessionId')
      .equals(id)
      .toArray();
    assert.ok(Math.abs(row.amountPln - 116.4) < 1e-9);
    const summary = await db.taxSummaries.get(id);
    assert.equal(summary?.missingRateCount, 0);
    const notices = (await noticesOf(id)).filter(
      (notice) => notice.code === 'nbp-table-b',
    );
    assert.deepEqual(notices, [
      { code: 'nbp-table-b', severity: 'info', count: 1, symbols: ['TWD'] },
    ]);
  });

  void it('raises no notice for table A currencies', async () => {
    useBothTables();
    const id = await calculateDividend('USD');
    assert.equal((await db.taxSummaries.get(id))?.missingRateCount, 0);
    assert.equal(await findNotice(id, 'nbp-table-b'), undefined);
  });

  void it('names a currency used only by a carry-in cost', async () => {
    useBothTables();
    const id = await seedCarryInSession({
      carryIn: {
        costBasis: 1000,
        currency: 'TWD',
        acquisitionDate: new Date(2023, 4, 15),
      },
    });
    await calculateSessionTaxes({ sessionId: id });
    assert.deepEqual((await findNotice(id, 'nbp-table-b'))?.symbols, ['TWD']);
  });
});

void describe('tax service: Russian roubles', () => {
  afterEach(resetAll);

  void it('keeps the row at PLN 0 and the form a draft', async () => {
    useBothTables();
    const id = await calculateDividend('RUB');
    const [row] = await db.dividendResults
      .where('sessionId')
      .equals(id)
      .toArray();
    assert.equal(row.amountPln, 0);
    assert.equal((await db.taxSummaries.get(id))?.missingRateCount, 1);
    assert.deepEqual(await findNotice(id, 'currency-unsupported'), {
      code: 'currency-unsupported',
      severity: 'draft',
      count: 1,
      symbols: ['RUB'],
    });
  });

  void it('raises no notice for a supported currency', async () => {
    useBothTables();
    const id = await calculateDividend('USD');
    assert.equal(await findNotice(id, 'currency-unsupported'), undefined);
  });

  void it('blocks the form for a buy that is still held', async () => {
    useBothTables();
    const { id } = await createSession({ year: 2025 });
    await db.trades.add({
      ...saleOf({ sessionId: id, datetime: new Date(2025, 2, 20) }),
      type: 'buy',
      currency: 'RUB',
      commissionCurrency: 'RUB',
    });
    await calculateSessionTaxes({ sessionId: id });
    assert.equal((await db.taxSummaries.get(id))?.missingRateCount, 1);
    assert.deepEqual((await findNotice(id, 'currency-unsupported'))?.symbols, [
      'RUB',
    ]);
  });
});

void describe('tax service: inputs that change during a calculation', () => {
  const TODAY = '2026-10-14';

  beforeEach(() => {
    useToday(TODAY);
  });
  afterEach(resetAll);

  /** Runs `edit` while an NBP request is waiting; `limit` caps the edits. */
  function editDuringFetch(args: {
    edit: () => Promise<unknown>;
    limit?: number;
    failing?: boolean;
  }): { edits: () => number } {
    const nbp = fakeNbp({
      today: TODAY,
      rates: { '2026-03-12': 4.0, '2026-03-13': 4.0 },
      ...(args.failing ? { failCurrencies: ['USD'] } : {}),
    });
    let edits = 0;
    mock.method(
      globalThis,
      'fetch',
      async (input: Parameters<typeof nbp>[0]) => {
        if (edits < (args.limit ?? 1)) {
          edits++;
          await args.edit();
        }
        return nbp(input);
      },
    );
    return { edits: () => edits };
  }

  void it('stores the result of the edited data, never of the old', async () => {
    const id = await seedMarchSale();
    editDuringFetch({
      edit: () =>
        db.trades.where('sessionId').equals(id).modify({ proceeds: 2000 }),
    });

    await calculateSessionTaxes({ sessionId: id });

    // USD 2,000 x 4.00 - 100 = 7,900; 19% = 1,501.
    const summary = await db.taxSummaries.get(id);
    assert.equal(summary?.pit38[22], 8000);
    assert.equal(summary.pit38[35], 1501);
    const rows = await db.tradeResults.where('sessionId').equals(id).toArray();
    assert.deepEqual(
      rows.map((r) => r.proceedsPln),
      [8000],
    );
  });

  void it('follows a changed prior loss', async () => {
    const id = await seedMarchSale();
    editDuringFetch({
      edit: () =>
        db.priorLosses.add({
          sessionId: id,
          year: 2025,
          totalLossPln: 1000,
          alreadyDeductedPln: 0,
          method: 'one-off',
        }),
    });
    await calculateSessionTaxes({ sessionId: id });
    // The method reaches the calculation: 1,000 and not 500.
    assert.equal((await db.taxSummaries.get(id))?.pit38[30], 1000);
  });

  void it('follows a changed setting', async () => {
    const id = await seedMarchSale();
    editDuringFetch({
      edit: () =>
        updateSession({ id, changes: { dividendCreditCap: 'domestic19' } }),
    });
    await calculateSessionTaxes({ sessionId: id });
    const summary = await db.taxSummaries.get(id);
    assert.equal(summary?.options?.dividendCreditCap, 'domestic19');
  });

  void it('follows a changed country', async () => {
    const id = await seedMarchSale();
    editDuringFetch({
      edit: () =>
        db.symbolCountryOverrides.add({
          sessionId: id,
          symbol: 'AAPL',
          country: 'IE',
        }),
    });
    await calculateSessionTaxes({ sessionId: id });
    assert.deepEqual(
      (await db.taxSummaries.get(id))?.pitZg.map((z) => z.country),
      ['IE'],
    );
  });

  void it('gives up after two changes and keeps the earlier result', async () => {
    const id = await seedMarchSale();
    editDuringFetch({ edit: async () => undefined });
    await calculateSessionTaxes({ sessionId: id });
    const before = await db.taxSummaries.get(id);
    const { calculatedAt } = (await db.sessions.get(id)) ?? {};
    assert.equal(before?.pit38[22], 4000);

    // Failed requests are not cached, so every attempt asks again.
    mock.restoreAll();
    await clearRateCache();
    let proceeds = 1000;
    const { edits } = editDuringFetch({
      edit: () => {
        proceeds += 1;
        return db.trades.where('sessionId').equals(id).modify({ proceeds });
      },
      limit: Infinity,
      failing: true,
    });
    await assert.rejects(
      calculateSessionTaxes({ sessionId: id }),
      InputsChangedError,
    );
    assert.ok(edits() >= 2);
    assert.deepEqual(await db.taxSummaries.get(id), before);
    const session = await db.sessions.get(id);
    assert.deepEqual(session?.calculatedAt, calculatedAt);
  });

  void it('ignores fields that do not affect the result', async () => {
    const id = await seedMarchSale();
    const { edits } = editDuringFetch({
      edit: () =>
        updateSession({
          id,
          changes: { rulesNoticePending: false, dataUpdatedAt: new Date() },
        }),
      limit: Infinity,
      failing: true,
    });
    await calculateSessionTaxes({ sessionId: id });
    assert.ok(edits() >= 1);
    assert.equal((await db.sessions.get(id))?.status, 'calculated');
  });

  void it('writes nothing for a session deleted meanwhile', async () => {
    const id = await seedMarchSale();
    editDuringFetch({ edit: () => deleteSession({ id }) });
    await assert.rejects(
      calculateSessionTaxes({ sessionId: id }),
      InputsChangedError,
    );
    assert.equal(await db.sessions.count(), 0);
    assert.equal(await db.tradeResults.count(), 0);
    assert.equal(await db.taxSummaries.count(), 0);
  });

  void it('reports a session that never existed', async () => {
    await assert.rejects(
      calculateSessionTaxes({ sessionId: 'nope' }),
      /Session nope not found/,
    );
  });
});

/** Weekday rates for the upgrade fixture: every day has its own rate. */
function upgradeRates(): Record<string, number> {
  const rates: Record<string, number> = {};
  const day = new Date(2025, 9, 1);
  for (let i = 0; day <= new Date(2027, 0, 29); i++) {
    const month = String(day.getMonth() + 1).padStart(2, '0');
    const date = String(day.getDate()).padStart(2, '0');
    if (day.getDay() !== 0 && day.getDay() !== 6) {
      rates[`${String(day.getFullYear())}-${month}-${date}`] =
        3.5 + ((i * 37) % 101) / 200;
    }
    day.setDate(day.getDate() + 1);
  }
  return rates;
}

const at = (year: number, month: number, day: number) =>
  new Date(year, month - 1, day, 15, 30);

/**
 * Rows of a 2026 session that use every rule with an option: sales around both
 * year ends, a short with borrow fees, a merger, a vest, dividends taxed above
 * the treaty rate and a prior loss.
 */
async function seedUpgradeRows(sessionId: string): Promise<void> {
  const trade = {
    sessionId,
    account: 'ibkr:U1',
    currency: 'USD',
    commission: 1,
    commissionCurrency: 'USD',
  };
  await db.trades.bulkAdd([
    // Bought in 2025; one part sold on each side of both year ends.
    {
      ...trade,
      symbol: 'AAPL',
      isin: 'US0378331005',
      datetime: at(2025, 11, 3),
      type: 'buy',
      quantity: 40,
      price: 100,
      proceeds: -4000,
    },
    ...[at(2025, 12, 31), at(2026, 3, 12), at(2026, 12, 31)].map(
      (datetime) => ({
        ...trade,
        symbol: 'AAPL',
        isin: 'US0378331005',
        datetime,
        type: 'sell' as const,
        quantity: 10,
        price: 150,
        proceeds: 1500,
        foreignTax: 12,
      }),
    ),
    // Short with borrow fees.
    {
      ...trade,
      symbol: 'TSLA',
      isin: 'US88160R1014',
      datetime: at(2026, 5, 4),
      type: 'sell',
      positionEffect: 'open',
      quantity: 5,
      price: 300,
      proceeds: 1500,
    },
    {
      ...trade,
      symbol: 'TSLA',
      isin: 'US88160R1014',
      datetime: at(2026, 6, 15),
      type: 'buy',
      positionEffect: 'close',
      quantity: 5,
      price: 250,
      proceeds: -1250,
    },
    // Merged into NEW with cash, then sold.
    {
      ...trade,
      symbol: 'OLD',
      isin: 'US1111111111',
      datetime: at(2026, 2, 3),
      type: 'buy',
      quantity: 10,
      price: 50,
      proceeds: -500,
    },
    {
      ...trade,
      symbol: 'NEW',
      isin: 'US2222222222',
      datetime: at(2026, 9, 8),
      type: 'sell',
      quantity: 10,
      price: 60,
      proceeds: 600,
    },
    // Vest taxed as income.
    {
      ...trade,
      symbol: 'ACME',
      isin: 'US3333333333',
      datetime: at(2026, 4, 1),
      type: 'buy',
      source: 'rsu',
      quantity: 4,
      price: 0,
      proceeds: 0,
      commission: 0,
      incentive: { regime: 'taxed-at-acquisition', fmvPerShare: 80 },
    },
    {
      ...trade,
      symbol: 'ACME',
      isin: 'US3333333333',
      datetime: at(2026, 10, 7),
      type: 'sell',
      quantity: 4,
      price: 90,
      proceeds: 360,
    },
  ]);
  await db.transactionFees.bulkAdd(
    [18, 19, 20].map((day) => ({
      sessionId,
      symbol: 'TSLA',
      isin: 'US88160R1014',
      currency: 'USD',
      datetime: new Date(2026, 4, day),
      amount: 25,
      description: 'Borrow Fee',
    })),
  );
  await db.corporateActions.add({
    sessionId,
    account: 'ibkr:U1',
    type: 'merger',
    symbol: 'OLD',
    isin: 'US1111111111',
    datetime: at(2026, 7, 1),
    numerator: 1,
    denominator: 1,
    targetSymbol: 'NEW',
    targetIsin: 'US2222222222',
    conversionRatio: 1,
    cashPerShare: 20,
    cashCurrency: 'USD',
    cashTotalProceeds: 200,
    newSharesValue: 600,
  });
  const dividend = {
    sessionId,
    symbol: 'AAPL',
    isin: 'US0378331005',
    currency: 'USD',
  };
  await db.dividends.bulkAdd([
    {
      ...dividend,
      date: new Date(2026, 1, 12),
      amount: 200,
      withholdingTax: 0,
    },
    {
      ...dividend,
      date: new Date(2026, 7, 13),
      amount: 300,
      withholdingTax: 0,
    },
  ]);
  await db.withholdingTaxes.bulkAdd([
    { ...dividend, date: new Date(2026, 1, 12), amount: -30 },
    { ...dividend, date: new Date(2026, 7, 13), amount: -90 },
  ]);
  await db.creditInterests.add({
    sessionId,
    currency: 'USD',
    date: new Date(2026, 5, 4),
    amount: 12.34,
    description: 'USD Credit Interest',
  });
  await db.carryInPositions.add({
    sessionId,
    account: 'ibkr:U1',
    symbol: 'NEW',
    isin: 'US2222222222',
    quantity: 2,
    year: 2025,
    acquisitionDate: new Date(2025, 10, 20),
    costBasis: 90,
    currency: 'USD',
    costBasisSource: 'user',
  });
  await db.priorLosses.add({
    sessionId,
    year: 2024,
    totalLossPln: 700,
    alreadyDeductedPln: 0,
  });
}

async function runUpgraded(args: {
  tradeDateBasis: TradeDateBasis;
  shortBorrowFees: ShortBorrowFees;
}) {
  const { id } = await createSession({ year: 2026 });
  await updateSession({ id, changes: args });
  await seedUpgradeRows(id);
  await calculateSessionTaxes({ sessionId: id });
  const summary = await db.taxSummaries.get(id);
  assert.ok(summary);
  const rows = await db.tradeResults.where('sessionId').equals(id).toArray();
  const sells = rows.filter((r) => r.type === 'sell');
  return { summary, sells, codes: await codesOf(id) };
}

type Pit38 = Awaited<ReturnType<typeof runUpgraded>>['summary']['pit38'];

const filled = (fields: Pit38) =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== 0));

const upgradedCost = async (shortBorrowFees: ShortBorrowFees) => {
  const { summary } = await runUpgraded({
    tradeDateBasis: 'trade',
    shortBorrowFees,
  });
  return summary.pit38[23];
};

void describe('tax service: sessions from before v18 keep their results', () => {
  const TODAY = '2027-01-29';

  beforeEach(() => {
    useToday(TODAY);
    useNbp(TODAY, upgradeRates());
  });
  afterEach(resetAll);

  // Both sets of values were produced by running these rows through 8617df7,
  // the last version without options, with its settlement switch off and on.
  void it('trade date, borrow fees excluded: as in 8617df7', async () => {
    const { summary, codes } = await runUpgraded({
      tradeDateBasis: 'trade',
      shortBorrowFees: 'exclude',
    });
    assert.deepEqual(filled(summary.pit38), {
      22: 22015.5,
      23: 15541.02,
      26: 22015.5,
      27: 15541.02,
      28: 6474.48,
      30: 350,
      31: 6124,
      33: 1163.56,
      34: 94.08,
      35: 1069,
      47: 366.87,
      48: 282.45,
      49: 84.1,
      51: 1153.1,
    });
    assert.equal(summary.missingRateCount, 0);
    assert.deepEqual(codes, ['merger-unclassified']);
  });

  void it('settlement rate only, borrow fees excluded: as in 8617df7', async () => {
    const { summary, sells } = await runUpgraded({
      tradeDateBasis: 'settlement-rate-only',
      shortBorrowFees: 'exclude',
    });
    assert.deepEqual(filled(summary.pit38), {
      22: 21075.9,
      23: 15236.57,
      26: 21075.9,
      27: 15236.57,
      28: 5839.33,
      30: 350,
      31: 5489,
      33: 1042.91,
      34: 90.84,
      35: 952,
      47: 366.87,
      48: 282.45,
      49: 84.1,
      51: 1036.1,
    });
    assert.ok(sells.every((r) => r.taxDate === undefined));
  });

  void it('settlement date moves the sales of both year ends', async () => {
    const { summary, sells, codes } = await runUpgraded({
      tradeDateBasis: 'settlement',
      shortBorrowFees: 'exclude',
    });
    const rates = upgradeRates();
    // Sold on 31 Dec 2025, settled on 2 Jan 2026: a result of 2026. The sale
    // of 31 Dec 2026 settles on 4 Jan 2027 and is not.
    const apple = sells.filter((r) => r.symbol === 'AAPL');
    assert.deepEqual(
      apple.map((r) => [r.datetime.getFullYear(), r.taxDate, r.exchangeRate]),
      [
        [2025, new Date(2026, 0, 2), rates['2026-01-01']],
        [2026, new Date(2026, 2, 13), rates['2026-03-12']],
      ],
    );
    assert.equal(summary.missingRateCount, 0);
    for (const code of [
      'boundary-sales-undecided',
      'settles-next-year',
    ] as const) {
      assert.ok(codes.includes(code), code);
    }
    // The vest keeps its own date: USD 80 x 4 at the rate of 31 March.
    const vest = sells.find((r) => r.symbol === 'ACME');
    assert.ok(vest);
    assert.ok(
      Math.abs(
        vest.costPln - (320 * rates['2026-03-31'] + rates['2026-10-07']),
      ) < 1e-9,
    );
  });

  void it('deducts borrow fees only when the option says so', async () => {
    const rates = upgradeRates();
    // Fees of 18, 19 and 20 May, USD 25 each, at the rates of the day before.
    const fees =
      25 * (rates['2026-05-15'] + rates['2026-05-18'] + rates['2026-05-19']);
    const difference =
      (await upgradedCost('deduct')) - (await upgradedCost('exclude'));
    assert.ok(Math.abs(difference - fees) < 0.011, String(difference));
  });
});

/** Calculate a session and read its stored summary. */
const summaryOf = async (sessionId: string) => {
  await calculateSessionTaxes({ sessionId });
  const summary = await db.taxSummaries.get(sessionId);
  assert.ok(summary);
  return summary;
};

void describe('tax service: sales that settle in the next year', () => {
  const TODAY = '2027-01-29';
  const SOLD = new Date(2026, 11, 31, 15, 30);

  beforeEach(() => {
    useToday(TODAY);
    useNbp(TODAY, { '2026-12-30': 3.9, '2026-12-31': 4.0 });
  });
  afterEach(resetAll);

  const seed = (year: number, changes?: Partial<SessionRecord>) =>
    seedSale({
      year,
      datetime: SOLD,
      ...(changes ? { changes } : {}),
    });

  void it('counts a US sale of 31 December 2026 in 2027', async () => {
    const in2026 = await summaryOf(await seed(2026));
    assert.ok(Object.values(in2026.pit38).every((v) => v === 0));
    const in2027 = await summaryOf(await seed(2027));
    // Settled on Monday 4 January 2027: rate of 31 December.
    assert.equal(in2027.pit38[22], 4000);
    assert.equal(in2027.pit38[23], 100);
  });

  void it('asks when there is no session for the year before', async () => {
    const id = await seed(2027);
    await summaryOf(id);
    const notices = await noticesOf(id);
    assert.equal(
      notices.find((n) => n.code === 'boundary-sales-undecided')?.severity,
      'draft',
    );
  });

  void it('does not ask when the year before was calculated by settlement date', async () => {
    const before = await seed(2026);
    const id = await seed(2027);
    // Not calculated yet: its return is not known to leave the sale out.
    await summaryOf(id);
    assert.ok((await codesOf(id)).includes('boundary-sales-undecided'));

    await summaryOf(before);
    const summary = await summaryOf(id);
    const codes = await codesOf(id);
    assert.ok(codes.includes('boundary-sales-counted'));
    assert.ok(!codes.includes('boundary-sales-undecided'));
    assert.equal(summary.pit38[22], 4000);
    // The options say what the user chose, and they chose nothing.
    assert.equal(summary.options?.boundarySales, undefined);
  });

  void it('asks when the year before used the trade date', async () => {
    await summaryOf(await seed(2026, { tradeDateBasis: 'trade' }));
    const id = await seed(2027);
    await summaryOf(id);
    assert.ok((await codesOf(id)).includes('boundary-sales-undecided'));
  });

  void it('follows a stored answer that the year before confirms', async () => {
    await summaryOf(await seed(2026, { tradeDateBasis: 'trade' }));
    const id = await seed(2027, { boundarySales: 'previous-year' });
    assert.equal((await summaryOf(id)).pit38[22], 0);
    const codes = await codesOf(id);
    assert.ok(codes.includes('boundary-sales-excluded'));
    assert.ok(!codes.includes('basis-switch-gap'));
  });

  void it('disputes an answer that the year before contradicts', async () => {
    const before = await seed(2026);
    const id = await seed(2027, { boundarySales: 'previous-year' });
    // Without a calculated result there is nothing to compare the answer with.
    await summaryOf(id);
    assert.equal(await findNotice(id, 'basis-switch-gap'), undefined);

    await summaryOf(before);
    assert.equal(await isStoredResultStale({ sessionId: id }), true);
    await summaryOf(id);
    const gap = await findNotice(id, 'basis-switch-gap');
    assert.deepEqual([gap?.severity, gap?.count], ['draft', 1]);
    assert.deepEqual(gap?.details?.[0]?.date, SOLD);
    assert.equal(await findNotice(id, 'boundary-sales-excluded'), undefined);
  });

  void describe('any pair of options counts a sale once or stays a draft', () => {
    const bases = ['settlement', 'trade', 'settlement-rate-only'] as const;
    const answers = [undefined, 'previous-year', 'this-year'] as const;
    const problems = new Set<NoticeCode>([
      'basis-switch-gap',
      'boundary-sales-doubled',
      'boundary-sales-undecided',
    ]);

    /** Which of the two years counts the sale, and what is still open. */
    const calculateBoth = async (first: string, second: string) => {
      const counted = [
        (await summaryOf(first)).pit38[22] > 0,
        (await summaryOf(second)).pit38[22] > 0,
      ];
      const codes = await codesOf(second);
      return { counted, open: codes.filter((code) => problems.has(code)) };
    };

    const pairs = bases.flatMap((before) =>
      bases.flatMap((basis) =>
        answers.map((answer) => ({ before, basis, answer })),
      ),
    );
    for (const { before, basis, answer } of pairs) {
      void it(`${before}, ${basis}, answer ${String(answer)}`, async () => {
        const first = await seed(2026, { tradeDateBasis: before });
        const second = await seed(2027, {
          tradeDateBasis: basis,
          boundarySales: answer,
        });
        const { counted, open } = await calculateBoth(first, second);
        const once = counted[0] !== counted[1];
        assert.equal(open.length, once ? 0 : 1);

        // Either resolution counts the sale in exactly the year it names.
        await assignBoundarySales({ sessionId: second, answer: 'this-year' });
        assert.deepEqual(await calculateBoth(first, second), {
          counted: [false, true],
          open: [],
        });
        await assignBoundarySales({
          sessionId: second,
          answer: 'previous-year',
        });
        assert.deepEqual(await calculateBoth(first, second), {
          counted: [true, false],
          open: [],
        });
      });
    }
  });

  void it('goes stale with what it used from the year before', async () => {
    const before = await seed(2026);
    const id = await seed(2027);
    const isStale = () => isStoredResultStale({ sessionId: id });
    const expectStaleAfter = async (change: () => Promise<unknown>) => {
      await summaryOf(id);
      assert.equal(await isStale(), false);
      await change();
      assert.equal(await isStale(), true);
    };
    await expectStaleAfter(() => summaryOf(before));
    await expectStaleAfter(() =>
      updateSession({ id: before, changes: { tradeDateBasis: 'trade' } }),
    );
    await expectStaleAfter(() =>
      updateSession({ id: before, changes: { tradeDateBasis: 'settlement' } }),
    );
    await expectStaleAfter(() =>
      db.trades.where('sessionId').equals(before).modify({ quantity: 5 }),
    );
    await expectStaleAfter(() => deleteSession({ id: before }));

    // Changes that cannot affect the result.
    const other = await seed(2026);
    await summaryOf(id);
    await updateSession({ id: other, changes: { shortBorrowFees: 'exclude' } });
    await db.trades.add(
      saleOf({ sessionId: other, datetime: new Date(2026, 5, 1) }),
    );
    assert.equal(await isStale(), false);
  });

  void it('lists sales that only the session for the year before has', async () => {
    const before = await seed(2026);
    const { id } = await createSession({ year: 2027 });
    await summaryOf(id);
    const missing = await findNotice(id, 'boundary-sales-missing');
    assert.deepEqual([missing?.severity, missing?.count], ['draft', 1]);
    assert.deepEqual(missing?.details?.[0]?.date, SOLD);
    assert.equal(await findNotice(id, 'check-previous-december'), undefined);

    // By trade date the earlier session counts it itself.
    await updateSession({ id: before, changes: { tradeDateBasis: 'trade' } });
    await summaryOf(id);
    assert.equal(await findNotice(id, 'boundary-sales-missing'), undefined);

    await updateSession({
      id: before,
      changes: { tradeDateBasis: 'settlement' },
    });
    await db.trades.add(saleOf({ sessionId: id, datetime: SOLD }));
    await summaryOf(id);
    assert.equal(await findNotice(id, 'boundary-sales-missing'), undefined);

    await deleteSession({ id: before });
    await db.trades.clear();
    await summaryOf(id);
    assert.equal(await findNotice(id, 'boundary-sales-missing'), undefined);
    const check = await findNotice(id, 'check-previous-december');
    assert.equal(check?.severity, 'info');
  });

  void it('reports a sale that a change of basis drops from both years', async () => {
    await summaryOf(await seed(2026));
    // The 2027 statement does not list the sale; only the 2026 session has it.
    const { id } = await createSession({ year: 2027 });
    await updateSession({ id, changes: { tradeDateBasis: 'trade' } });
    await summaryOf(id);
    const gap = (await noticesOf(id)).find(
      (n) => n.code === 'basis-switch-gap',
    );
    assert.equal(gap?.severity, 'draft');
    assert.equal(gap.count, 1);
    assert.deepEqual(gap.symbols, ['AAPL']);
    assert.deepEqual(gap.details?.[0]?.date, SOLD);
    assert.deepEqual(gap.details[0].taxDate, new Date(2027, 0, 4));

    // The same row in both sessions is one sale.
    await db.trades.add(saleOf({ sessionId: id, datetime: SOLD }));
    await summaryOf(id);
    assert.equal(
      (await noticesOf(id)).find((n) => n.code === 'basis-switch-gap')?.count,
      1,
    );

    await updateSession({ id, changes: { tradeDateBasis: 'settlement' } });
    await summaryOf(id);
    assert.ok(!(await codesOf(id)).includes('basis-switch-gap'));
  });

  void it('uses a settlement date from the statement', async () => {
    const id = await seed(2026);
    await db.trades
      .where('sessionId')
      .equals(id)
      .modify({ settlementDate: new Date(2026, 11, 31) });
    // Rate of 30 December.
    assert.equal((await summaryOf(id)).pit38[22], 3900);
  });
});

/** Cost (poz. 23) of 100 shares worth USD 10,000 received on 10 March 2026. */
async function spinOffCost(settlementDate?: Date) {
  const { id } = await createSession({ year: 2026 });
  const row = {
    sessionId: id,
    symbol: 'SPUN',
    currency: 'USD',
    quantity: 100,
    price: 100,
    proceeds: 10_000,
    commission: 0,
    commissionCurrency: 'USD',
  };
  await db.trades.bulkAdd([
    {
      ...row,
      type: 'buy',
      datetime: new Date(2026, 2, 10),
      settlementDate,
    },
    { ...row, type: 'sell', datetime: new Date(2026, 5, 1) },
  ]);
  await calculateSessionTaxes({ sessionId: id });
  return (await db.taxSummaries.get(id))?.pit38[23];
}

// Shares received outside a market trade, added by hand as the docs advise.
// Income on receipt is converted at the rate of the last business day before it
// (art. 11a ust. 1 updof); the same value is the cost on sale (art. 22 ust. 1d),
// so the receipt date must be the settlement date of the buy.
void describe('tax service: spin-off shares added as a purchase', () => {
  const TODAY = '2026-10-14';

  beforeEach(() => {
    useToday(TODAY);
    // Received on Tuesday 10 March; sold on 1 June, settled on 2 June.
    useNbp(TODAY, { '2026-03-09': 4.0, '2026-03-10': 4.1, '2026-06-01': 4.2 });
  });
  afterEach(resetAll);

  void it('costs what was taxed when the receipt date is the settlement date', async () => {
    // USD 10,000 at the rate of 9 March, as for the income.
    assert.equal(await spinOffCost(new Date(2026, 2, 10)), 40_000);
  });

  void it('is converted at a later rate when the date is left to the estimate', async () => {
    // Estimated T+1: settled on 11 March, rate of 10 March.
    assert.equal(await spinOffCost(), 41_000);
  });
});

/** Ten shares with a cost of PLN 1,000 exchanged for new ones worth 300. */
async function runMerger(action: { cashCurrency?: string }) {
  const { id } = await createSession({ year: 2026 });
  await db.carryInPositions.add({
    sessionId: id,
    symbol: 'OLD',
    quantity: 10,
    year: 2023,
    costBasisPln: 1000,
    costBasisSource: 'user',
  });
  await db.corporateActions.add({
    sessionId: id,
    type: 'merger',
    symbol: 'OLD',
    datetime: new Date(2026, 6, 1),
    numerator: 1,
    denominator: 1,
    targetSymbol: 'NEW',
    conversionRatio: 1,
    newSharesValue: 300,
    mergerTreatment: 'taxable',
    ...action,
  });
  await calculateSessionTaxes({ sessionId: id });
  const summary = await db.taxSummaries.get(id);
  assert.ok(summary);
  return summary;
}

void describe('tax service: rows the calculation adds', () => {
  const TODAY = '2026-10-14';

  beforeEach(() => {
    useToday(TODAY);
    useNbp(TODAY, {
      '2025-04-30': 3.8,
      '2026-03-12': 4.0,
      '2026-04-30': 4.2,
      '2026-06-30': 5.0,
    });
  });
  afterEach(resetAll);

  void it('converts other costs at the rate of their payment date', async () => {
    const id = await seedSale({ year: 2026, datetime: new Date(2026, 2, 12) });
    const cost = { sessionId: id, currency: 'USD', amount: 10 } as const;
    await db.otherCosts.bulkAdd([
      { ...cost, kind: 'market-data', date: new Date(2026, 4, 1) },
      { ...cost, kind: 'account-fee', date: new Date(2025, 4, 1) },
      { ...cost, kind: 'account-fee', date: new Date(2027, 0, 4) },
    ]);
    await calculateSessionTaxes({ sessionId: id });
    const summary = await db.taxSummaries.get(id);
    // 100 + USD 10 x 4.20 (30 April 2026) + USD 10 x 3.80 (30 April 2025). The
    // cost paid in 2027 is left out.
    assert.equal(summary?.pit38[23], 180);
    assert.equal(summary.totalCostPln, 180);
    assert.equal(summary.missingRateCount, 0);
  });

  void it('values the new shares of a merger without cash', async () => {
    const summary = await runMerger({ cashCurrency: 'USD' });
    // USD 300 x 5.00 - 1,000 = 500 in section G; 19% = 95.
    assert.equal(summary.pit38[47], 95);
    assert.equal(summary.pit38[22], 0);
    assert.equal(summary.missingRateCount, 0);
  });

  void it('keeps the form a draft when the value has no currency', async () => {
    assert.ok(((await runMerger({})).missingRateCount ?? 0) > 0);
  });

  void it('stores the options and the number of skipped income rows', async () => {
    const id = await seedSale({ year: 2026, datetime: new Date(2026, 2, 12) });
    const warning = { section: 'Trades', message: '', rowCount: 2 } as const;
    await db.sessions.update(id, {
      importWarnings: [
        { ...warning, kind: 'parse-failure' },
        { ...warning, kind: 'unknown' },
      ],
    });
    await calculateSessionTaxes({ sessionId: id });
    assert.deepEqual((await db.taxSummaries.get(id))?.options, {
      tradeDateBasis: 'settlement',
      dividendCreditCap: 'treaty',
      shortBorrowFees: 'deduct',
      reduceAdrFeesFromDividends: false,
      boundarySales: undefined,
    });
    const skipped = (await noticesOf(id)).find(
      (n) => n.code === 'skipped-rows',
    );
    assert.deepEqual([skipped?.severity, skipped?.count], ['info', 2]);
  });

  void it('raises a country conflict until the user sets the country', async () => {
    const { id } = await createSession({ year: 2026 });
    const dividend = {
      sessionId: id,
      symbol: 'DUP',
      currency: 'PLN',
      amount: 100,
      withholdingTax: 0,
    };
    await db.dividends.bulkAdd([
      { ...dividend, isin: 'US0378331005', date: new Date(2026, 1, 2) },
      { ...dividend, isin: 'IE00B4L5Y983', date: new Date(2026, 5, 2) },
    ]);
    const run = async (scope?: 'dividends' | 'gains') => {
      await db.symbolCountryOverrides.clear();
      if (scope) {
        await db.symbolCountryOverrides.add({
          sessionId: id,
          symbol: 'DUP',
          country: 'IE',
          scope,
        });
      }
      await calculateSessionTaxes({ sessionId: id });
      return (await codesOf(id)).includes('country-conflict');
    };
    assert.equal(await run(), true);
    assert.equal(await run('gains'), true);
    assert.equal(await run('dividends'), false);
  });
});
