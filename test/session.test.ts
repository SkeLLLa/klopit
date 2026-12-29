import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { TaxSummaryRecord } from '../src/lib/db.js';

// Imported after fake-indexeddb: `db.ts` opens the database on load.
const [
  { db },
  { DERIVED_TABLES, INPUT_TABLES },
  {
    createSession,
    deleteSession,
    InputsChangedError,
    isStoredResultStale,
    resolveCalculationOptions,
    updateSession,
  },
  { describeImportWarning },
] = await Promise.all([
  import('../src/lib/db.js'),
  import('../src/lib/db-tables.js'),
  import('../src/lib/services/session.js'),
  import('../src/lib/services/import-warnings.js'),
]);

/** Per-session tables: all but the session itself and the shared rate cache. */
const CHILD_TABLES = [...INPUT_TABLES, ...DERIVED_TABLES].filter(
  (name) => name !== 'sessions' && name !== 'nbpRates',
);

void describe('createSession', () => {
  void it('starts with the settlement date, treaty cap and deducted borrow fees', async () => {
    const { id } = await createSession({ year: 2026 });
    const session = await db.sessions.get(id);
    assert.ok(session);
    assert.deepEqual(resolveCalculationOptions({ session }), {
      tradeDateBasis: 'settlement',
      dividendCreditCap: 'treaty',
      shortBorrowFees: 'deduct',
      reduceAdrFeesFromDividends: false,
      boundarySales: undefined,
    });
    assert.equal(session.rulesNoticePending, undefined);
  });
});

void describe('isStoredResultStale', () => {
  void it('reads the stored result, so one of an older version is stale', async () => {
    const { id } = await createSession({ year: 2026 });
    const isStale = () => isStoredResultStale({ sessionId: id });
    assert.equal(await isStale(), false);

    // An old tab calculated after the last change of the data.
    await db.sessions.update(id, {
      calculatedAt: new Date(2026, 1, 2),
      dataUpdatedAt: new Date(2026, 1, 1),
    });
    const summary = { sessionId: id, year: 2026 } as TaxSummaryRecord;
    await db.taxSummaries.put(summary);
    assert.equal(await isStale(), true);

    const options = resolveCalculationOptions({ session: {} });
    await db.taxSummaries.put({ ...summary, options });
    assert.equal(await isStale(), false);
    await db.sessions.update(id, { dataUpdatedAt: new Date(2026, 1, 3) });
    assert.equal(await isStale(), true);
  });
});

void describe('resolveCalculationOptions', () => {
  void it('falls back to the behaviour before v18', () => {
    assert.deepEqual(resolveCalculationOptions({ session: {} }), {
      tradeDateBasis: 'trade',
      dividendCreditCap: 'treaty',
      shortBorrowFees: 'exclude',
      reduceAdrFeesFromDividends: false,
      boundarySales: undefined,
    });
  });

  void it('returns the stored choices', async () => {
    const { id } = await createSession({ year: 2026 });
    const options = {
      tradeDateBasis: 'trade',
      dividendCreditCap: 'domestic19',
      shortBorrowFees: 'exclude',
      reduceAdrFeesFromDividends: true,
      boundarySales: 'this-year',
    } as const;
    await updateSession({ id, changes: options });
    const session = await db.sessions.get(id);
    assert.ok(session);
    assert.deepEqual(resolveCalculationOptions({ session }), options);
  });
});

void describe('deleteSession', () => {
  void it('leaves no row of the session in any table and keeps other sessions', async () => {
    const gone = await createSession({ year: 2025 });
    const kept = await createSession({ year: 2026 });
    for (const { id: sessionId } of [gone, kept]) {
      for (const name of CHILD_TABLES) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- few rows, order is irrelevant
        await db.table(name).add({ sessionId, symbol: 'AAPL', year: 2024 });
      }
    }

    await deleteSession({ id: gone.id });

    assert.equal(await db.sessions.get(gone.id), undefined);
    assert.ok(await db.sessions.get(kept.id));
    for (const name of CHILD_TABLES) {
      const rows = db.table(name).where('sessionId');
      assert.deepEqual(
        [
          // oxlint-disable-next-line eslint/no-await-in-loop -- read-only checks
          await rows.equals(gone.id).count(),
          // oxlint-disable-next-line eslint/no-await-in-loop -- read-only checks
          await db.table(name).where('sessionId').equals(kept.id).count(),
        ],
        [0, 1],
        name,
      );
    }
  });
});

void describe('otherCosts', () => {
  void it('marks the session as changed when a cost is added', async () => {
    const { id } = await createSession({ year: 2026 });
    assert.equal((await db.sessions.get(id))?.dataUpdatedAt, undefined);
    await db.otherCosts.add({
      sessionId: id,
      kind: 'market-data',
      date: new Date(2026, 4, 1),
      currency: 'USD',
      amount: 5,
    });
    // The hook writes after the transaction has completed.
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    assert.ok((await db.sessions.get(id))?.dataUpdatedAt instanceof Date);
  });
});

void describe('shared contracts', () => {
  void it('InputsChangedError can be told apart from other errors', () => {
    const error: unknown = new InputsChangedError();
    assert.ok(error instanceof InputsChangedError);
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'InputsChangedError');
  });

  void it('describeImportWarning returns the stored text', () => {
    assert.equal(
      describeImportWarning({
        warning: {
          section: 'Trades',
          kind: 'parse-failure',
          rowCount: 1,
          message: 'Trades: 1 rows failed to parse',
        },
      }),
      'Trades: 1 rows failed to parse',
    );
  });
});
