import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';

import { NbpFetchError, NbpRateNotYetPublishedError } from '../src/core/nbp.js';
import { fakeNbp, parseNbpUrl, urlOf } from './helpers/fake-nbp.js';

(globalThis as unknown as { $state: <T>(value: T) => T }).$state = (value) =>
  value;

const [
  { db },
  {
    clearRateCache,
    fetchRatesForDay,
    fetchRatesForSession,
    getCachedRates,
    getFixingRate,
    getTradeSettlementFixingRate,
    todayInWarsaw,
  },
  { createSession, getSession, updateSession },
  { calculateSessionTaxes },
] = await Promise.all([
  import('../src/lib/db.js'),
  import('../src/lib/services/rates.js'),
  import('../src/lib/services/session.js'),
  import('../src/lib/services/tax.js'),
]);

async function cacheRate(args: {
  currency: string;
  date: string;
  rate: number;
}) {
  await db.nbpRates.put({
    id: `${args.currency}:${args.date}`,
    currency: args.currency,
    date: args.date,
    rate: args.rate,
    table: `A/${args.date}`,
  });
}

void describe('rates service', () => {
  afterEach(async () => {
    mock.restoreAll();
    await clearRateCache();
    await db.sessions.clear();
    await db.trades.clear();
  });

  void it('keeps ordinary fixing rates tied to the day before the transaction date', async () => {
    await cacheRate({ currency: 'USD', date: '2025-01-02', rate: 4.05 });
    await cacheRate({ currency: 'USD', date: '2025-01-03', rate: 4.1 });

    const rate = await getFixingRate({ currency: 'USD', date: '2025-01-03' });

    assert.equal(rate.date, '2025-01-02');
    assert.equal(rate.rate, 4.05);
  });

  void it('uses the previous NBP business day before estimated T+2 settlement for trades', async () => {
    await cacheRate({ currency: 'USD', date: '2025-01-03', rate: 4.1 });

    const rate = await getTradeSettlementFixingRate({
      currency: 'USD',
      date: '2025-01-02',
    });

    assert.equal(rate.date, '2025-01-03');
    assert.equal(rate.rate, 4.1);
  });

  void it('skips weekends while estimating T+2 settlement dates', async () => {
    await cacheRate({ currency: 'USD', date: '2025-01-06', rate: 4.2 });

    const rate = await getTradeSettlementFixingRate({
      currency: 'USD',
      date: '2025-01-03',
    });

    assert.equal(rate.date, '2025-01-06');
    assert.equal(rate.rate, 4.2);
  });

  void it('reports missing trade settlement rates against the settlement reference date', async () => {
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

    await assert.rejects(
      getTradeSettlementFixingRate({
        currency: 'USD',
        date: '2025-01-03',
      }),
      /before 2025-01-07/,
    );
  });

  void it('fetches uncached settlement-date trade rates before returning them', async () => {
    mock.method(globalThis, 'fetch', async () => {
      return new Response(
        JSON.stringify({
          table: 'A',
          currency: 'dolar amerykanski',
          code: 'USD',
          rates: [
            {
              no: '003/A/NBP/2025',
              effectiveDate: '2025-01-03',
              mid: 4.1,
            },
          ],
        }),
        {
          headers: { 'content-type': 'application/json' },
          status: 200,
        },
      );
    });

    const rate = await getTradeSettlementFixingRate({
      currency: 'USD',
      date: '2025-01-02',
    });

    assert.equal(rate.date, '2025-01-03');
    assert.equal(rate.rate, 4.1);
  });

  void it('keeps the settlement-date trade rate setting disabled by default', async () => {
    const session = await createSession({ year: 2025 });

    assert.equal(session.useSettlementDateForTradeRates, false);
  });

  void it('persists the settlement-date trade rate setting on sessions', async () => {
    const session = await createSession({ year: 2025 });

    await updateSession({
      id: session.id,
      changes: { useSettlementDateForTradeRates: true },
    });

    const updated = await getSession({ id: session.id });
    assert.equal(updated?.useSettlementDateForTradeRates, true);
  });

  void it('prefetches trade rates through the estimated T+2 settlement window', async () => {
    const session = await createSession({ year: 2025 });
    const requestedUrls: string[] = [];
    mock.method(
      globalThis,
      'fetch',
      async (input: Parameters<typeof fetch>[0]) => {
        requestedUrls.push(
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url,
        );
        return new Response(
          JSON.stringify({
            table: 'A',
            currency: 'dolar amerykanski',
            code: 'USD',
            rates: [
              {
                no: '003/A/NBP/2025',
                effectiveDate: '2025-01-07',
                mid: 4.15,
              },
            ],
          }),
          {
            headers: { 'content-type': 'application/json' },
            status: 200,
          },
        );
      },
    );

    await db.trades.add({
      sessionId: session.id,
      symbol: 'AAPL',
      currency: 'USD',
      datetime: new Date(2025, 0, 3, 10, 0, 0),
      quantity: 1,
      price: 100,
      proceeds: 100,
      commission: 1,
      commissionCurrency: 'USD',
      type: 'sell',
    });

    await fetchRatesForSession({ sessionId: session.id });

    assert.equal(requestedUrls.length, 1);
    assert.match(
      requestedUrls[0],
      /\/USD\/2024-12-20\/2025-01-07\/\?format=json$/,
    );
  });

  void it('prefetches up to settlement dates, fees and other costs of the year', async () => {
    const { id: sessionId } = await createSession({ year: 2025 });
    const requests: string[] = [];
    mock.method(
      globalThis,
      'fetch',
      // A rate near the end of both ranges, so both currencies count as table A
      // ones.
      fakeNbp({
        today: '2026-10-14',
        rates: { '2025-04-10': 4.2, '2025-04-30': 4.3 },
        requests,
      }),
    );
    // Thursday before Easter: settles on Wednesday 23 April, later than T+2
    // business days would say.
    await db.trades.add({
      sessionId,
      symbol: 'SAP',
      currency: 'EUR',
      datetime: new Date(2025, 3, 17, 10, 0, 0),
      quantity: 1,
      price: 100,
      proceeds: 100,
      commission: 0,
      commissionCurrency: 'EUR',
      type: 'sell',
    });
    const range = async () => {
      requests.length = 0;
      await clearRateCache();
      await fetchRatesForSession({ sessionId });
      return requests
        .map((url) => url.replace(/^.*\/a\//i, '').replace(/\/\?.*$/, ''))
        .toSorted();
    };
    assert.deepEqual(await range(), ['EUR/2025-04-03/2025-04-23']);

    await db.transactionFees.add({
      sessionId,
      symbol: 'TSLA',
      currency: 'USD',
      datetime: new Date(2025, 4, 5),
      amount: 1,
      description: 'Borrow Fee',
    });
    const cost = { sessionId, kind: 'account-fee', amount: 1 } as const;
    await db.otherCosts.bulkAdd([
      { ...cost, currency: 'EUR', date: new Date(2025, 4, 6) },
      // Not of this year: neither its currency nor its date counts.
      { ...cost, currency: 'GBP', date: new Date(2015, 4, 6) },
    ]);
    assert.deepEqual(await range(), [
      'EUR/2025-04-03/2025-05-06',
      'USD/2025-04-03/2025-05-06',
    ]);
    await db.transactionFees.clear();
    await db.otherCosts.clear();
  });
});

function useClock(now: Date) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now });
}

function endDateOf(url: string): string {
  const dates = url.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
  return dates[dates.length - 1];
}

void describe('rates service near "today" (NBP publication)', () => {
  // Wed 2026-10-14, 10:00 Warsaw: before table A is published (~12:15).
  const TODAY = '2026-10-14';
  const BEFORE_PUBLICATION = new Date('2026-10-14T08:00:00Z');
  const AFTER_PUBLICATION = new Date('2026-10-14T11:00:00Z');

  afterEach(async () => {
    mock.timers.reset();
    mock.restoreAll();
    await clearRateCache();
    await db.sessions.clear();
    await db.trades.clear();
  });

  void it('derives today from the Europe/Warsaw calendar day', () => {
    // 23:30 UTC on Oct 13 is already Oct 14 in Warsaw (UTC+2).
    assert.equal(todayInWarsaw(new Date('2026-10-13T23:30:00Z')), TODAY);
    useClock(BEFORE_PUBLICATION);
    assert.equal(todayInWarsaw(), TODAY);
  });

  void it('fetchRatesForSession does not request ranges ending after today', async () => {
    useClock(BEFORE_PUBLICATION);
    const session = await createSession({ year: 2026 });
    const requests: string[] = [];
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({
        today: TODAY,
        rates: { '2026-10-12': 4.0, '2026-10-13': 4.05 },
        requests,
      }),
    );
    await db.trades.add({
      sessionId: session.id,
      symbol: 'AAPL',
      currency: 'USD',
      datetime: new Date(2026, 9, 13, 10, 0, 0),
      quantity: 1,
      price: 100,
      proceeds: 100,
      commission: 1,
      commissionCurrency: 'USD',
      type: 'sell',
    });

    await fetchRatesForSession({ sessionId: session.id });

    assert.ok(requests.length > 0);
    for (const url of requests) {
      assert.ok(endDateOf(url) <= TODAY, `requested past today: ${url}`);
    }
    assert.equal((await db.nbpRates.get('USD:2026-10-13'))?.rate, 4.05);
  });

  void it('getFixingRate prefetch is clamped to today', async () => {
    useClock(BEFORE_PUBLICATION);
    const requests: string[] = [];
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({ today: TODAY, rates: { '2026-10-12': 4.0 }, requests }),
    );

    const rate = await getFixingRate({ currency: 'USD', date: '2026-10-13' });

    assert.equal(rate.date, '2026-10-12');
    assert.equal(rate.rate, 4.0);
    assert.equal(requests.length, 1);
    // Clamped end; start moved back to keep the full 93-day window.
    assert.match(requests[0], /\/USD\/2026-07-14\/2026-10-14\/\?format=json$/);
  });

  void it('does not cache null for today before publication', async () => {
    useClock(BEFORE_PUBLICATION);
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({
        today: TODAY,
        rates: { '2026-10-12': 4.0, '2026-10-13': 4.05 },
      }),
    );

    const result = await getCachedRates({
      currency: 'USD',
      startDate: '2026-10-10',
      endDate: TODAY,
    });

    assert.equal(result.get(TODAY), undefined);
    assert.equal(await db.nbpRates.get(`USD:${TODAY}`), undefined);
    // A past Sunday is a legitimate "no table" entry.
    const sunday = await db.nbpRates.get('USD:2026-10-11');
    assert.equal(sunday?.rate, null);
    assert.equal(sunday.fetchedAt, TODAY);
    assert.equal((await db.nbpRates.get('USD:2026-10-13'))?.fetchedAt, TODAY);
  });

  void it("picks up today's rate once it is published", async () => {
    useClock(BEFORE_PUBLICATION);
    const rates: Record<string, number> = {
      '2026-10-12': 4.0,
      '2026-10-13': 4.05,
    };
    mock.method(globalThis, 'fetch', fakeNbp({ today: TODAY, rates }));
    await getCachedRates({
      currency: 'USD',
      startDate: '2026-10-10',
      endDate: TODAY,
    });

    useClock(AFTER_PUBLICATION);
    rates[TODAY] = 4.1;

    const rate = await getFixingRate({ currency: 'USD', date: '2026-10-15' });

    assert.equal(rate.date, TODAY);
    assert.equal(rate.rate, 4.1);
  });

  void it('revalidates a legacy null record without fetchedAt', async () => {
    useClock(BEFORE_PUBLICATION);
    await db.nbpRates.put({
      id: 'USD:2026-10-13',
      currency: 'USD',
      date: '2026-10-13',
      rate: null,
      table: '',
    });
    await cacheRate({ currency: 'USD', date: '2026-10-12', rate: 4.0 });
    const requests: string[] = [];
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({ today: TODAY, rates: { '2026-10-13': 4.05 }, requests }),
    );

    const rate = await getFixingRate({ currency: 'USD', date: TODAY });

    assert.equal(rate.date, '2026-10-13');
    assert.equal(rate.rate, 4.05);
    assert.ok(requests.length > 0);
  });

  void it('trusts a null record fetched on a later day (no refetch)', async () => {
    useClock(BEFORE_PUBLICATION);
    await db.nbpRates.put({
      id: 'USD:2026-10-13',
      currency: 'USD',
      date: '2026-10-13',
      rate: null,
      table: '',
      fetchedAt: TODAY,
    });
    await cacheRate({ currency: 'USD', date: '2026-10-12', rate: 4.0 });
    const fetchMock = mock.method(
      globalThis,
      'fetch',
      fakeNbp({ today: TODAY, rates: {} }),
    );

    const rate = await getFixingRate({ currency: 'USD', date: TODAY });

    assert.equal(rate.date, '2026-10-12');
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  void it('never fetches or stores future dates', async () => {
    useClock(BEFORE_PUBLICATION);
    const fetchMock = mock.method(
      globalThis,
      'fetch',
      fakeNbp({ today: TODAY, rates: {} }),
    );

    const result = await getCachedRates({
      currency: 'USD',
      startDate: '2026-10-20',
      endDate: '2026-10-22',
    });

    assert.equal(fetchMock.mock.callCount(), 0);
    assert.deepEqual(
      [...result.entries()],
      [
        ['2026-10-20', undefined],
        ['2026-10-21', undefined],
        ['2026-10-22', undefined],
      ],
    );
    assert.equal(await db.nbpRates.count(), 0);
  });

  void it('throws NbpRateNotYetPublishedError instead of walking back past today', async () => {
    useClock(BEFORE_PUBLICATION);
    await cacheRate({ currency: 'USD', date: '2026-10-13', rate: 4.05 });
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({ today: TODAY, rates: { '2026-10-13': 4.05 } }),
    );

    // T+2 from Wed 10-14 is Fri 10-16; the required table (Thu 10-15) is in
    // the future.
    await assert.rejects(
      getTradeSettlementFixingRate({ currency: 'USD', date: TODAY }),
      (e) =>
        e instanceof NbpRateNotYetPublishedError &&
        /not yet published/.test(e.message),
    );
    // Same for today's table before publication.
    await assert.rejects(
      getFixingRate({ currency: 'USD', date: '2026-10-15' }),
      NbpRateNotYetPublishedError,
    );
  });

  void it('fetchRatesForSession tolerates one failing currency', async () => {
    useClock(BEFORE_PUBLICATION);
    const session = await createSession({ year: 2026 });
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({
        today: TODAY,
        rates: { '2026-10-12': 4.0 },
        failCurrencies: ['EUR'],
      }),
    );
    await db.trades.add({
      sessionId: session.id,
      symbol: 'AAPL',
      currency: 'USD',
      datetime: new Date(2026, 9, 13, 10, 0, 0),
      quantity: 1,
      price: 100,
      proceeds: 100,
      commission: 1,
      commissionCurrency: 'EUR',
      type: 'sell',
    });

    await fetchRatesForSession({ sessionId: session.id });

    assert.equal((await db.nbpRates.get('USD:2026-10-12'))?.rate, 4.0);
    assert.equal(await db.nbpRates.where('currency').equals('EUR').count(), 0);
  });
});

const requestsOf = (requests: string[], table: 'A' | 'B') =>
  requests.filter((url) => parseNbpUrl(url).table === table);

/** A rate on every Wednesday of the span. */
function weekly(args: { from: string; to: string; rate: number }) {
  const rates: Record<string, number> = {};
  const day = new Date(`${args.from}T00:00:00Z`);
  for (;;) {
    const date = day.toISOString().slice(0, 10);
    if (date > args.to) return rates;
    if (day.getUTCDay() === 3) rates[date] = args.rate;
    day.setUTCDate(day.getUTCDate() + 1);
  }
}

const rubRateOn = async (date: string) => {
  const rate = await getFixingRate({ currency: 'RUB', date });
  return [rate.date, rate.rate];
};

void describe('rates service: table B', () => {
  const TODAY = '2026-10-14';
  // Published NBP rates: TWD is only in table B, RUB moved there in 2022.
  const TWD = {
    '2025-02-26': 0.1201,
    '2025-03-05': 0.1184,
    '2025-03-12': 0.1168,
    '2025-03-19': 0.1164,
    '2025-03-26': 0.1167,
  };
  const RUB_A = {
    '2022-03-04': 0.038,
    '2022-03-07': 0.0335,
    '2022-03-08': 0.033,
  };
  const RUB_B = {
    '2022-03-09': 0.0333,
    '2022-03-16': 0.0428,
    '2022-03-23': 0.0411,
  };

  /** Install the fake NBP and the clock; returns the list of requests. */
  function useNbp(
    state: Partial<Parameters<typeof fakeNbp>[0]> = {},
  ): string[] {
    const today = state.today ?? TODAY;
    const requests: string[] = [];
    useClock(new Date(`${today}T12:00:00Z`));
    mock.method(
      globalThis,
      'fetch',
      fakeNbp({
        rates: {},
        ratesOf: { TWD: {}, RUB: RUB_A },
        ratesB: { TWD, RUB: RUB_B },
        ...state,
        today,
        requests,
      }),
    );
    return requests;
  }

  afterEach(async () => {
    mock.timers.reset();
    mock.restoreAll();
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  void it('uses the last table B before the event, never the same day', async () => {
    useNbp();
    const thursday = await getFixingRate({
      currency: 'TWD',
      date: '2025-03-20',
    });
    assert.deepEqual(
      [thursday.date, thursday.rate, thursday.currency],
      ['2025-03-19', 0.1164, 'TWD'],
    );
    assert.match(thursday.table, /\/B\/NBP\//);

    const wednesday = await getFixingRate({
      currency: 'twd',
      date: '2025-03-19',
    });
    assert.deepEqual([wednesday.date, wednesday.rate], ['2025-03-12', 0.1168]);
  });

  void it('applies the same rule to an estimated settlement date', async () => {
    useNbp();
    // Tue 18 March + 2 business days = Thu 20 March.
    const rate = await getTradeSettlementFixingRate({
      currency: 'TWD',
      date: '2025-03-18',
    });
    assert.deepEqual([rate.date, rate.rate], ['2025-03-19', 0.1164]);
  });

  void it('does not stop at an older table B cached by an earlier lookup', async () => {
    useNbp({ today: '2025-03-10' });
    const first = await getFixingRate({ currency: 'TWD', date: '2025-03-10' });
    assert.deepEqual([first.date, first.rate], ['2025-03-05', 0.1184]);

    mock.restoreAll();
    useNbp({ today: '2025-03-20' });
    const second = await getFixingRate({ currency: 'TWD', date: '2025-03-20' });
    assert.deepEqual([second.date, second.rate], ['2025-03-19', 0.1164]);
  });

  void it('keeps table A and table B days under separate ids', async () => {
    useNbp();
    await getFixingRate({ currency: 'TWD', date: '2025-03-20' });

    assert.equal((await db.nbpRates.get('TWD:2025-03-19'))?.rate, null);
    const record = await db.nbpRates.get('TWD/B:2025-03-19');
    assert.deepEqual([record?.currency, record?.rate], ['TWD', 0.1164]);
    assert.equal((await db.nbpRates.get('TWD/B:2025-03-20'))?.rate, null);
  });

  void it('covers the longest gap between two tables B, 12 days', async () => {
    useNbp({
      today: '2030-01-10',
      ratesB: { TWD: { '2029-12-21': 0.12, '2030-01-02': 0.13 } },
    });
    const before = await getFixingRate({ currency: 'TWD', date: '2030-01-02' });
    assert.deepEqual([before.date, before.rate], ['2029-12-21', 0.12]);
    const after = await getFixingRate({ currency: 'TWD', date: '2030-01-03' });
    assert.deepEqual([after.date, after.rate], ['2030-01-02', 0.13]);
  });

  void it('never asks table B for a table A currency, including over a holiday', async () => {
    const requests = useNbp({
      rates: { '2025-12-23': 3.58, '2025-12-29': 3.59 },
    });
    // 24-26 December are holidays, followed by a weekend.
    const rate = await getFixingRate({ currency: 'USD', date: '2025-12-29' });

    assert.deepEqual([rate.date, rate.rate], ['2025-12-23', 3.58]);
    assert.equal(requests.length, 1);
    assert.equal(requestsOf(requests, 'B').length, 0);
  });

  void it('throws a table A failure without asking table B', async () => {
    const requests = useNbp({ failCurrencies: ['TWD'] });
    await assert.rejects(
      getFixingRate({ currency: 'TWD', date: '2025-03-20' }),
      (e) => e instanceof NbpFetchError && e.status === 500,
    );
    assert.equal(requests.length, 1);
    assert.equal(requestsOf(requests, 'B').length, 0);

    const timedOut: string[] = [];
    mock.restoreAll();
    mock.method(
      globalThis,
      'fetch',
      async (input: Parameters<typeof fetch>[0]) => {
        timedOut.push(urlOf(input));
        throw new DOMException('The operation timed out', 'TimeoutError');
      },
    );
    await assert.rejects(
      getFixingRate({ currency: 'TWD', date: '2025-03-20' }),
      /timed out/,
    );
    assert.equal(timedOut.length, 1);
    assert.equal(requestsOf(timedOut, 'B').length, 0);
  });

  void it('answers a second lookup from the cache', async () => {
    const requests = useNbp();
    await getFixingRate({ currency: 'TWD', date: '2025-03-20' });
    assert.deepEqual(
      [requestsOf(requests, 'A').length, requestsOf(requests, 'B').length],
      [1, 1],
    );
    await getFixingRate({ currency: 'TWD', date: '2025-03-20' });
    assert.equal(requests.length, 2);
  });

  void it('keeps the error text for a code in neither table', async () => {
    useNbp();
    await assert.rejects(
      getFixingRate({ currency: 'XXX', date: '2025-03-20' }),
      {
        message:
          'Could not find NBP fixing rate for XXX within 14 days before 2025-03-20',
      },
    );
  });

  void it('waits when the day before the event is today', async () => {
    const requests = useNbp({ today: '2025-03-19' });
    await assert.rejects(
      getFixingRate({ currency: 'TWD', date: '2025-03-20' }),
      NbpRateNotYetPublishedError,
    );
    assert.equal(requestsOf(requests, 'B').length, 0);
  });

  void it('switches RUB to table B on the day NBP moved it', async () => {
    const requests = useNbp();
    assert.deepEqual(await rubRateOn('2022-03-17'), ['2022-03-16', 0.0428]);
    assert.deepEqual(await rubRateOn('2022-03-10'), ['2022-03-09', 0.0333]);
    assert.equal(requestsOf(requests, 'A').length, 0);
    assert.deepEqual(await rubRateOn('2022-03-09'), ['2022-03-08', 0.033]);
  });

  void it('calculates 40 TWD dividends with one table B prefetch', async () => {
    const requests = useNbp({
      ratesB: {
        TWD: weekly({ from: '2024-12-01', to: '2025-12-31', rate: 0.12 }),
      },
    });
    const { id: sessionId } = await createSession({ year: 2025 });
    await db.dividends.bulkAdd(
      Array.from({ length: 40 }, (_, i) => ({
        sessionId,
        symbol: '2330',
        isin: 'TW0002330008',
        currency: 'TWD',
        date: new Date(2025, 0, 2 + i * 9),
        amount: 1000,
        withholdingTax: 0,
      })),
    );

    await calculateSessionTaxes({ sessionId });

    const results = await db.dividendResults
      .where('sessionId')
      .equals(sessionId)
      .toArray();
    assert.equal(results.length, 40);
    assert.equal((await db.taxSummaries.get(sessionId))?.missingRateCount, 0);
    const count = requestsOf(requests, 'B').length;
    assert.ok(count >= 1 && count <= 5, `${String(count)} table B requests`);
    assert.equal(new Set(requests).size, requests.length, 'repeated request');

    requests.length = 0;
    await calculateSessionTaxes({ sessionId });
    assert.deepEqual(requests, []);
  });

  void it('asks table B once for 40 rows in a currency that left table A', async () => {
    // BGN: last in table A at the end of 2025, never in table B.
    const requests = useNbp({
      ratesOf: { BGN: { '2025-12-30': 2.16, '2025-12-31': 2.161 } },
      ratesB: {},
    });
    const { id: sessionId } = await createSession({ year: 2026 });
    const row = {
      sessionId,
      symbol: 'X',
      currency: 'BGN',
      amount: 100,
      withholdingTax: 0,
    };
    await db.dividends.bulkAdd([
      { ...row, date: new Date(2026, 0, 5) },
      ...Array.from({ length: 40 }, (_, i) => ({
        ...row,
        symbol: `X${String(i)}`,
        date: new Date(2026, 2, 1 + (i % 31)),
      })),
    ]);

    await calculateSessionTaxes({ sessionId });
    assert.equal((await db.taxSummaries.get(sessionId))?.missingRateCount, 40);
    assert.equal(new Set(requests).size, requests.length, 'repeated request');
    const count = requestsOf(requests, 'B').length;
    assert.ok(count >= 1 && count <= 5, `${String(count)} table B requests`);
  });

  void it('prefetches table B for a carry-in from an earlier year', async () => {
    const requests = useNbp();
    const { id: sessionId } = await createSession({ year: 2026 });
    await db.carryInPositions.bulkAdd(
      ['2330', '2317', '2454'].map((symbol) => ({
        sessionId,
        symbol,
        quantity: 10,
        year: 2025,
        acquisitionDate: new Date(2025, 2, 20),
        costBasis: 1000,
        currency: 'TWD',
      })),
    );

    await calculateSessionTaxes({ sessionId });
    const ranges = requests.map((url) => {
      const { table, start, end } = parseNbpUrl(url);
      return `${table} ${start} ${end}`;
    });
    assert.deepEqual(ranges, [
      'A 2025-03-06 2025-03-20',
      'B 2025-03-06 2025-03-20',
    ]);
    const rate = await getFixingRate({ currency: 'TWD', date: '2025-03-20' });
    assert.equal(rate.rate, 0.1164);

    requests.length = 0;
    await calculateSessionTaxes({ sessionId });
    assert.deepEqual(requests, []);
  });

  void it('prefetches both tables for a RUB range that reaches the move', async () => {
    const requests = useNbp();
    const { id: sessionId } = await createSession({ year: 2022 });
    const dividend = {
      sessionId,
      symbol: 'GAZP',
      currency: 'RUB',
      amount: 100,
      withholdingTax: 0,
    };
    await db.dividends.add({ ...dividend, date: new Date(2022, 2, 8) });
    await fetchRatesForSession({ sessionId });
    assert.equal(requestsOf(requests, 'B').length, 0);

    await db.dividends.add({ ...dividend, date: new Date(2022, 2, 17) });
    await fetchRatesForSession({ sessionId });
    assert.equal(requestsOf(requests, 'B').length, 1);
    assert.equal((await db.nbpRates.get('RUB/B:2022-03-16'))?.rate, 0.0428);
  });

  void it('does not prefetch table B when table A failed or was not covered', async () => {
    const requests = useNbp({ failCurrencies: ['TWD'] });
    const { id: sessionId } = await createSession({ year: 2025 });
    const dividend = { sessionId, symbol: 'X', amount: 100, withholdingTax: 0 };
    await db.dividends.add({
      ...dividend,
      currency: 'TWD',
      date: new Date(2025, 2, 20),
    });
    await fetchRatesForSession({ sessionId });
    assert.equal(requests.length, 1);
    assert.equal(requestsOf(requests, 'B').length, 0);

    // Dated in the future: only two days of the range can be fetched, and no
    // USD rate among them proves nothing.
    await db.dividends.clear();
    await db.dividends.add({
      ...dividend,
      currency: 'USD',
      date: new Date(2026, 9, 27),
    });
    requests.length = 0;
    await fetchRatesForSession({ sessionId });
    assert.equal(requests.length, 1);
    assert.equal(requestsOf(requests, 'B').length, 0);
  });

  void it('logs a failed table B prefetch instead of throwing it', async () => {
    useNbp();
    const nbp = fakeNbp({ today: TODAY, rates: {} });
    let failed = 0;
    mock.method(
      globalThis,
      'fetch',
      async (input: Parameters<typeof fetch>[0]) => {
        if (parseNbpUrl(input).table === 'A') return nbp(input);
        failed++;
        return new Response('500', { status: 500 });
      },
    );
    const { id: sessionId } = await createSession({ year: 2025 });
    await db.dividends.add({
      sessionId,
      symbol: '2330',
      currency: 'TWD',
      date: new Date(2025, 2, 20),
      amount: 100,
      withholdingTax: 0,
    });
    await fetchRatesForSession({ sessionId });
    assert.equal(failed, 1);
  });

  void it('fetchRatesForDay asks table B only without a table A rate in the fortnight before', async () => {
    const requests = useNbp({
      rates: { '2025-03-20': 3.85, '2025-03-21': 3.86 },
    });
    // A day with a table A rate: the single request of that day, as before.
    await fetchRatesForDay({ currency: 'USD', date: '2025-03-21' });
    assert.equal(requests.length, 1);
    assert.match(requests[0], /\/rates\/a\/USD\/2025-03-21\/\?format=json$/);
    // A Saturday, and a day that has not come yet.
    await fetchRatesForDay({ currency: 'USD', date: '2025-03-22' });
    await fetchRatesForDay({ currency: 'USD', date: '2026-10-20' });
    assert.equal(requestsOf(requests, 'B').length, 0);

    // A Friday: the last table B is that of Wednesday.
    await fetchRatesForDay({ currency: 'twd', date: '2025-03-21' });
    assert.equal(requestsOf(requests, 'B').length, 1);
    assert.equal((await db.nbpRates.get('TWD/B:2025-03-19'))?.rate, 0.1164);
    await fetchRatesForDay({ currency: 'RUB', date: '2022-03-17' });
    assert.equal((await db.nbpRates.get('RUB/B:2022-03-16'))?.rate, 0.0428);
  });
});
