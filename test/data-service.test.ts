import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import type {
  CorporateAction,
  PriorYearLoss,
  Trade,
} from '../src/core/types.js';

const runes = globalThis as unknown as {
  $state: <T>(value: T) => T;
  $effect: (fn: () => (() => void) | undefined) => void;
};
runes.$state = (value) => value;
let stopEffect: (() => void) | undefined;
runes.$effect = (fn) => {
  stopEffect = fn();
};

const [
  { db },
  data,
  { createSession },
  { describeEntryError, parseNumberInput, validateDividendInput },
  { useLiveQuery },
] = await Promise.all([
  import('../src/lib/db.js'),
  import('../src/lib/services/data.js'),
  import('../src/lib/services/session.js'),
  import('../src/lib/utils/dividend-input.js'),
  import('../src/lib/utils/live-query.svelte.js'),
]);

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function rejects(p: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof data.ManualEntryValidationError);
    assert.equal(e.code, code);
    assert.ok(describeEntryError(e).length > 0);
    return true;
  });
}

/** Runs a write and tells whether it marked the session stale. */
async function marksStale(
  sessionId: string,
  write: () => Promise<unknown>,
): Promise<boolean> {
  const calculatedAt = new Date(2026, 0, 1);
  await db.sessions.update(sessionId, {
    calculatedAt,
    dataUpdatedAt: calculatedAt,
  });
  await write();
  await settle();
  const session = await db.sessions.get(sessionId);
  return (session?.dataUpdatedAt ?? calculatedAt) > calculatedAt;
}

async function newSession(): Promise<string> {
  return (await createSession({ year: 2026 })).id;
}

const sale: Trade = {
  symbol: 'ACME',
  currency: 'USD',
  datetime: new Date(2026, 11, 30, 15, 30),
  quantity: 10,
  price: 100,
  proceeds: 1000,
  commission: 1,
  commissionCurrency: 'USD',
  type: 'sell',
};

void describe('data service', () => {
  afterEach(async () => {
    stopEffect?.();
    stopEffect = undefined;
    await settle();
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  void describe('trades', () => {
    void it('stores a settlement date on or after the trade day', async () => {
      const sessionId = await newSession();
      // Midnight of the trade day is earlier than the execution time, not than the day.
      const id = await data.addTrade({
        sessionId,
        trade: { ...sale, settlementDate: new Date(2026, 11, 30) },
      });
      await data.updateTrade({
        id,
        changes: { settlementDate: new Date(2026, 11, 31) },
      });
      assert.deepEqual(
        (await db.trades.get(id))?.settlementDate,
        new Date(2026, 11, 31),
      );
      await data.updateTrade({ id, changes: { settlementDate: undefined } });
      assert.equal(
        'settlementDate' in ((await db.trades.get(id)) ?? {}),
        false,
      );
    });

    void it('rejects a settlement date before the trade day', async () => {
      const sessionId = await newSession();
      await rejects(
        data.addTrade({
          sessionId,
          trade: { ...sale, settlementDate: new Date(2026, 11, 29) },
        }),
        'settlement-before-trade',
      );
      const id = await data.addTrade({
        sessionId,
        trade: { ...sale, settlementDate: new Date(2026, 11, 31) },
      });
      await rejects(
        data.updateTrade({ id, changes: { datetime: new Date(2027, 0, 2) } }),
        'settlement-before-trade',
      );
      assert.deepEqual((await db.trades.get(id))?.datetime, sale.datetime);
    });

    void it('clears foreign tax fields when erased or when a sale becomes a buy', async () => {
      const sessionId = await newSession();
      const trade: Trade = {
        ...sale,
        foreignTax: 25,
        foreignTaxDate: new Date(2026, 11, 31),
      };
      const id = await data.addTrade({ sessionId, trade });
      await data.updateTrade({ id, changes: { foreignTaxDate: undefined } });
      let row = await db.trades.get(id);
      assert.equal(row?.foreignTax, 25);
      assert.equal(row.foreignTaxDate, undefined);

      await data.updateTrade({
        id,
        changes: { foreignTaxDate: new Date(2026, 11, 31) },
      });
      await data.updateTrade({ id, changes: { foreignTax: undefined } });
      row = await db.trades.get(id);
      assert.equal(row?.foreignTax, undefined);
      assert.equal(row?.foreignTaxDate, undefined);

      const other = await data.addTrade({ sessionId, trade });
      await data.updateTrade({ id: other, changes: { type: 'buy' } });
      row = await db.trades.get(other);
      assert.equal(row?.foreignTax, undefined);
      assert.equal(row?.foreignTaxDate, undefined);
    });

    void it('rejects non-finite amounts and leaves unrelated fields alone', async () => {
      const sessionId = await newSession();
      const id = await data.addTrade({
        sessionId,
        trade: { ...sale, foreignTax: 25 },
      });
      await rejects(
        data.updateTrade({ id, changes: { proceeds: NaN } }),
        'amount-invalid',
      );
      await rejects(
        data.updateTrade({ id, changes: { foreignTax: -1 } }),
        'foreign-tax-invalid',
      );
      await rejects(
        data.updateTrade({ id, changes: { datetime: new Date(NaN) } }),
        'date-invalid',
      );
      await data.updateTrade({ id, changes: { price: 101 } });
      assert.equal((await db.trades.get(id))?.foreignTax, 25);
    });
  });

  void describe('interest and withholding', () => {
    void it('rejects a NaN interest amount', async () => {
      const sessionId = await newSession();
      const id = await db.creditInterests.add({
        sessionId,
        currency: 'USD',
        date: new Date(2026, 5, 1),
        amount: 10,
        description: 'Credit Interest',
      });
      assert.ok(id !== undefined);
      await rejects(
        data.updateCreditInterest({ id, changes: { amount: NaN } }),
        'amount-invalid',
      );
      await rejects(
        data.updateCreditInterest({ id, changes: { currency: ' ' } }),
        'currency-required',
      );
      await rejects(
        data.updateCreditInterest({ id, changes: { date: new Date(NaN) } }),
        'date-invalid',
      );
      await data.updateCreditInterest({ id, changes: { amount: 12 } });
      assert.equal((await db.creditInterests.get(id))?.amount, 12);
    });

    void it('persists and clears the withholding purpose', async () => {
      const sessionId = await newSession();
      const id = await data.addWithholdingTax({
        sessionId,
        withholding: {
          symbol: 'ACME',
          currency: 'USD',
          date: new Date(2026, 5, 1),
          amount: -15,
          purpose: 'sale',
        },
      });
      assert.equal((await db.withholdingTaxes.get(id))?.purpose, 'sale');
      await data.updateWithholdingTax({ id, changes: { purpose: undefined } });
      assert.equal((await db.withholdingTaxes.get(id))?.purpose, undefined);
      await rejects(
        data.updateWithholdingTax({ id, changes: { amount: NaN } }),
        'amount-invalid',
      );
      await rejects(
        data.updateWithholdingTax({ id, changes: { date: new Date(NaN) } }),
        'date-invalid',
      );
    });
  });

  void describe('prior losses (art. 9 ust. 3)', () => {
    const loss: PriorYearLoss = {
      year: 2025,
      totalLossPln: 100_000,
      alreadyDeductedPln: 50_000,
    };

    void it('rejects invalid amounts on add and edit', async () => {
      const sessionId = await newSession();
      const add = (changes: Partial<PriorYearLoss>) =>
        data.addPriorYearLoss({ sessionId, loss: { ...loss, ...changes } });
      await rejects(add({ totalLossPln: NaN }), 'amount-invalid');
      await rejects(add({ year: NaN }), 'loss-year-invalid');
      await rejects(add({ alreadyDeductedPln: -1 }), 'deducted-invalid');
      await rejects(
        add({ alreadyDeductedPln: 100_001 }),
        'deducted-exceeds-loss',
      );
      const id = await add({});
      await rejects(
        data.updatePriorYearLoss({ id, changes: { totalLossPln: NaN } }),
        'amount-invalid',
      );
      assert.equal((await db.priorLosses.get(id))?.totalLossPln, 100_000);
    });

    void it('allows the one-off method once, for losses from 2019 on', async () => {
      const sessionId = await newSession();
      const id = await data.addPriorYearLoss({
        sessionId,
        loss: { ...loss, year: 2019, method: 'one-off' },
      });
      assert.equal((await db.priorLosses.get(id))?.method, 'one-off');
      await rejects(
        data.updatePriorYearLoss({ id, changes: { oneOffUsed: true } }),
        'one-off-not-allowed',
      );
      await rejects(
        data.updatePriorYearLoss({ id, changes: { year: 2018 } }),
        'one-off-not-allowed',
      );
      await data.updatePriorYearLoss({
        id,
        changes: { method: 'half', oneOffUsed: true },
      });
      assert.equal((await db.priorLosses.get(id))?.oneOffUsed, true);
    });
  });

  void describe('other costs', () => {
    const cost = {
      kind: 'margin-interest',
      date: new Date(2026, 5, 30),
      currency: 'usd',
      amount: 12.5,
      note: ' June ',
    } as const;

    void it('creates, updates and deletes, each marking the session stale', async () => {
      const sessionId = await newSession();
      let id = 0;
      assert.ok(
        await marksStale(sessionId, async () => {
          id = await data.addOtherCost({ sessionId, cost });
        }),
      );
      assert.deepEqual(await db.otherCosts.get(id), {
        ...cost,
        id,
        sessionId,
        currency: 'USD',
        note: 'June',
      });
      assert.ok(
        await marksStale(sessionId, () =>
          data.updateOtherCost({
            id,
            cost: { ...cost, kind: 'account-fee', amount: 20, note: '' },
          }),
        ),
      );
      const updated = await db.otherCosts.get(id);
      assert.equal(updated?.kind, 'account-fee');
      assert.equal(updated.amount, 20);
      assert.equal(updated.note, undefined);
      assert.equal(updated.sessionId, sessionId);
      assert.ok(
        await marksStale(sessionId, () => data.deleteOtherCost({ id })),
      );
      assert.equal(await db.otherCosts.count(), 0);
    });

    void it('rejects unknown kinds and invalid values', async () => {
      const sessionId = await newSession();
      const add = (changes: object) =>
        data.addOtherCost({ sessionId, cost: { ...cost, ...changes } });
      await rejects(add({ kind: 'software' }), 'cost-kind-invalid');
      await rejects(add({ amount: NaN }), 'amount-invalid');
      await rejects(add({ amount: 0 }), 'amount-invalid');
      await rejects(add({ currency: '' }), 'currency-required');
      await rejects(add({ date: new Date(NaN) }), 'date-invalid');
      assert.equal(await db.otherCosts.count(), 0);
    });
  });

  void describe('mergers', () => {
    const merger = {
      type: 'merger',
      symbol: 'OLD',
      isin: 'US0000000001',
      targetIsin: 'US0000000002',
      datetime: new Date(2026, 3, 1),
      numerator: 1,
      denominator: 1,
    } as const;

    void it('suggests taxable only when both ISINs are known and none is Polish', () => {
      const suggest = data.suggestMergerTreatment;
      assert.equal(suggest(merger), 'taxable');
      assert.equal(suggest({ ...merger, isin: 'PLOPTTC00011' }), undefined);
      assert.equal(
        suggest({ ...merger, targetIsin: 'pl0000000001' }),
        undefined,
      );
      assert.equal(suggest({ ...merger, targetIsin: undefined }), undefined);
      assert.equal(
        suggest({ ...merger, mergerTreatment: 'neutral' }),
        undefined,
      );
      assert.equal(suggest({ ...merger, type: 'stock-split' }), undefined);
    });

    void it('stores the treatment and value, and drops it on a type change', async () => {
      const sessionId = await newSession();
      const id = await db.corporateActions.add({ ...merger, sessionId });
      assert.ok(id !== undefined);
      await data.updateCorporateAction({
        id,
        changes: { mergerTreatment: 'taxable', newSharesValue: 1500 },
      });
      const row = await db.corporateActions.get(id);
      assert.equal(row?.mergerTreatment, 'taxable');
      assert.equal(row.newSharesValue, 1500);
      await rejects(
        data.updateCorporateAction({ id, changes: { newSharesValue: -1 } }),
        'new-shares-value-invalid',
      );
      await data.updateCorporateAction({
        id,
        changes: { type: 'stock-split' },
      });
      assert.equal(
        (await db.corporateActions.get(id))?.mergerTreatment,
        undefined,
      );
    });
  });

  void describe('stock splits', () => {
    void it('refuses a ratio that is empty, zero, negative or not finite', async () => {
      const sessionId = await newSession();
      const id = await db.corporateActions.add({
        type: 'stock-split',
        symbol: 'ACME',
        datetime: new Date(2026, 3, 1),
        numerator: 4,
        denominator: 1,
        sessionId,
      });
      assert.ok(id !== undefined);
      const update = (changes: Partial<CorporateAction>) =>
        data.updateCorporateAction({ id, changes });
      await Promise.all(
        [0, -2, NaN, Infinity].flatMap((bad) => [
          rejects(update({ numerator: bad }), 'split-ratio-invalid'),
          rejects(update({ denominator: bad }), 'split-ratio-invalid'),
        ]),
      );
      await rejects(
        update({ numerator: -4, denominator: -1 }),
        'split-ratio-invalid',
      );
      await rejects(
        update({ numerator: undefined } as object),
        'split-ratio-invalid',
      );
      assert.equal((await db.corporateActions.get(id))?.numerator, 4);

      await update({ numerator: 1, denominator: 3 });
      assert.equal((await db.corporateActions.get(id))?.denominator, 3);
      // A merger is not calculated from these numbers.
      await update({ type: 'merger', numerator: 0 });
      await rejects(update({ type: 'stock-split' }), 'split-ratio-invalid');
    });
  });

  void describe('number inputs', () => {
    void it('accepts the numbers and nulls Svelte binds', () => {
      assert.equal(parseNumberInput(15), 15);
      assert.equal(parseNumberInput(0), 0);
      assert.equal(parseNumberInput(' 1.5 '), 1.5);
      assert.equal(parseNumberInput(null), undefined);
      assert.equal(parseNumberInput(''), undefined);
      assert.ok(Number.isNaN(parseNumberInput('abc')));
    });

    void it('validates a dividend form with number-bound values', () => {
      const form = {
        symbol: 'ACME',
        dateText: '01.06.2026',
        dateParsed: true,
        amount: 100,
        currency: 'USD',
        withholding: 15,
        withholdingLocked: false,
        country: '',
        countryInputShown: false,
        countryKnown: true,
      };
      assert.deepEqual(validateDividendInput(form), {});
      assert.deepEqual(
        validateDividendInput({ ...form, withholding: null }),
        {},
      );
      assert.deepEqual(validateDividendInput({ ...form, amount: null }), {
        amount: 'must-be-positive',
      });
    });

    void it('describes a failed write', () => {
      assert.match(describeEntryError(new Error('quota')), /quota/);
      assert.match(describeEntryError('closed'), /closed/);
    });
  });

  void describe('useLiveQuery', () => {
    void it('calls the querier once per change when its inputs are named', async () => {
      const sessionId = await newSession();
      let calls = 0;
      let depReads = 0;
      const query = useLiveQuery(
        () => {
          calls += 1;
          return db.trades.where('sessionId').equals(sessionId).count();
        },
        { deps: () => (depReads += 1) },
      );
      // Read inside the effect, where Svelte tracks it.
      assert.equal(depReads, 1);
      await settle();
      assert.equal(calls, 1);
      assert.equal(query.current, 0);
      await data.addTrade({ sessionId, trade: sale });
      await settle();
      assert.equal(calls, 2);
      assert.equal(query.current, 1);
    });

    void it('reads the inputs synchronously when they are not named', () => {
      let calls = 0;
      useLiveQuery(() => (calls += 1));
      assert.equal(calls, 1);
    });

    void it('exposes an error', async (t) => {
      const log = t.mock.method(console, 'error', () => undefined);
      const query = useLiveQuery(() => Promise.reject(new Error('no storage')));
      await settle();
      assert.ok(query.error instanceof Error);
      assert.equal(query.error.message, 'no storage');
      assert.equal(query.current, undefined);
      assert.equal(log.mock.callCount(), 1);
    });
  });
});
