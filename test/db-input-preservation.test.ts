import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Dexie } from 'dexie';

import { DERIVED_TABLES, INPUT_TABLES } from '../src/lib/db-tables.js';
import { KlopitDB } from '../src/lib/db.js';
import { importBackup, parseBackup } from '../src/lib/services/backup.js';
import { isSessionStale } from '../src/lib/utils/stale.js';

/**
 * Policy guard (see CONTRIBUTING.md, "Database Schema Upgrades"): an upgrade
 * must never clear or drop an INPUT table. DERIVED tables may be cleared, but
 * the affected sessions must then be reset to 'draft' or marked stale.
 */
const INPUT: readonly string[] = INPUT_TABLES;
const DERIVED: readonly string[] = DERIVED_TABLES;
/** Input tables that exist since v8; `otherCosts` was added in v18. */
const INPUT_BEFORE_V18 = INPUT.filter((name) => name !== 'otherCosts');

const LATEST_VERSION = 18;

/** Cumulative store definitions of every shipped version, up to `upTo`. */
function declareVersions(db: Dexie, upTo: number): void {
  const versions: Record<number, Record<string, string>> = {
    1: {
      sessions: 'id, year',
      trades: '++id, sessionId, symbol, datetime',
      dividends: '++id, sessionId, symbol, date',
      corporateActions: '++id, sessionId, datetime',
      tradeResults: '++id, sessionId, symbol, datetime',
      dividendResults: '++id, sessionId, symbol, date',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    },
    2: {
      withholdingTaxes: '++id, sessionId, symbol, date',
      carryInPositions: '++id, sessionId, symbol',
      transactionFees: '++id, sessionId, symbol, datetime',
    },
    3: { symbolCountryOverrides: '++id, sessionId, symbol' },
    4: { sessions: 'id, year' },
    6: { priorLosses: '++id, sessionId, year, [sessionId+year]' },
    8: {
      creditInterests: '++id, sessionId, date',
      creditInterestResults: '++id, sessionId, date',
    },
    10: {
      trades:
        '++id, sessionId, symbol, datetime, [sessionId+symbol], [sessionId+symbol+isin]',
      dividends:
        '++id, sessionId, symbol, date, [sessionId+symbol], [sessionId+symbol+isin]',
    },
    11: { sessions: 'id, year' },
  };
  for (let v = 1; v <= upTo; v++) db.version(v).stores(versions[v] ?? {});
}

function openLegacyAt(version: number, name: string): Dexie {
  const legacy = new Dexie(name);
  declareVersions(legacy, version);
  return legacy;
}

const uniqueName = (): string =>
  `klopit_preserve_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

/**
 * Seeds a database at `from`, upgrades it to the latest version, and checks
 * every INPUT row.
 */
async function checkStep(from: number): Promise<void> {
  const dbName = uniqueName();
  const legacy = openLegacyAt(from, dbName);
  await legacy.open();

  // All these tables exist at v8. Rows are minimal on purpose: they only
  // have to survive the step.
  const sessionId = 'preserve-session';
  const now = new Date();
  const rows: Record<string, object> = {
    sessions: {
      id: sessionId,
      year: 2024,
      createdAt: now,
      updatedAt: now,
      files: [],
      status: 'calculated',
    },
    trades: { sessionId, symbol: 'AAPL', datetime: now },
    dividends: { sessionId, symbol: 'AAPL', date: now },
    withholdingTaxes: { sessionId, symbol: 'AAPL', date: now },
    carryInPositions: { sessionId, symbol: 'AAPL' },
    transactionFees: { sessionId, symbol: 'AAPL', datetime: now },
    creditInterests: { sessionId, date: now },
    corporateActions: { sessionId, datetime: now },
    priorLosses: { sessionId, year: 2022 },
    symbolCountryOverrides: { sessionId, symbol: 'AAPL' },
  };
  assert.deepEqual(Object.keys(rows).toSorted(), INPUT_BEFORE_V18.toSorted());
  await Promise.all(
    Object.entries(rows).map(([table, row]) => legacy.table(table).add(row)),
  );
  legacy.close();

  // The production class runs every upgrade after `from`, including the
  // `from` -> `from + 1` step; starting at each version covers each step's
  // upgrade function against realistic leftovers of the previous one.
  const klopit = new KlopitDB(dbName);
  await klopit.open();
  try {
    await Promise.all(
      INPUT_BEFORE_V18.map(async (table) => {
        assert.equal(
          await klopit.table(table).count(),
          1,
          `upgrade from v${String(from)} lost rows from input table "${table}"`,
        );
      }),
    );
  } finally {
    klopit.close();
  }
}

void describe('KlopitDB input-table preservation', () => {
  void it('classifies every table as INPUT or DERIVED', () => {
    const db = new KlopitDB(uniqueName());
    const actual = db.tables.map((t) => t.name).toSorted();
    const expected = [...INPUT, ...DERIVED].toSorted();
    assert.deepEqual(
      actual,
      expected,
      'New table detected: add it to INPUT or DERIVED in this test (and follow CONTRIBUTING.md upgrade policy).',
    );
  });

  void it('keeps every INPUT row when upgrading from each version v8..v17 (every N-1 -> N step)', async () => {
    for (let from = 8; from < LATEST_VERSION; from++) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- steps share no state but run in order for readable failures
      await checkStep(from);
    }
  });

  void it('keeps realistic v15 rows through v16 and marks sessions stale', async () => {
    const dbName = uniqueName();
    const legacy = openLegacyAt(15, dbName);
    await legacy.open();
    const now = new Date('2024-06-01T00:00:00Z');
    const calculatedAt = new Date('2024-07-01T00:00:00Z');
    const account = 'ibkr:U1';
    const session = (id: string, status: string, files: object[]): object => ({
      id,
      year: 2024,
      createdAt: now,
      updatedAt: now,
      files,
      status,
      calculatedAt: status === 'calculated' ? calculatedAt : undefined,
      dataUpdatedAt: now,
    });
    const file = (broker: string): object => ({
      name: `${broker}.csv`,
      broker,
      size: 1,
      importedAt: now,
    });
    await legacy
      .table('sessions')
      .bulkAdd([
        session('single', 'calculated', [file('ibkr')]),
        session('multi', 'calculated', [file('ibkr'), file('schwab')]),
        session('accounts', 'calculated', []),
        session('draft', 'draft', [file('ibkr')]),
      ]);
    await legacy.table('trades').bulkAdd([
      {
        sessionId: 'single',
        symbol: 'AAPL',
        datetime: now,
        type: 'buy',
        account,
        incentive: { regime: 'art-11-4', taxedIncomePln: 100 },
      },
      {
        sessionId: 'accounts',
        symbol: 'AAPL',
        datetime: now,
        type: 'buy',
        account: 'ibkr:U1',
      },
      {
        sessionId: 'accounts',
        symbol: 'AAPL',
        datetime: now,
        type: 'buy',
        account: 'ibkr:U2',
      },
      { sessionId: 'multi', symbol: 'MSFT', datetime: now, type: 'sell' },
    ]);
    await legacy.table('corporateActions').add({
      sessionId: 'accounts',
      type: 'transfer',
      symbol: 'AAPL',
      datetime: now,
      numerator: 1,
      denominator: 1,
      fromAccount: 'ibkr:U1',
      toAccount: 'ibkr:U2',
      quantity: 5,
    });
    await legacy.table('carryInPositions').add({
      sessionId: 'accounts',
      symbol: 'AAPL',
      account: 'ibkr:U2',
      quantity: 3,
    });
    await legacy.table('symbolCountryOverrides').add({
      sessionId: 'single',
      symbol: 'AAPL',
      country: 'IE',
      scope: 'dividends',
    });
    await legacy
      .table('tradeResults')
      .add({ sessionId: 'single', symbol: 'AAPL', datetime: now });
    legacy.close();

    const klopit = new KlopitDB(dbName);
    await klopit.open();
    try {
      const trades = await klopit.trades.toArray();
      assert.equal(trades.length, 4);
      assert.deepEqual(
        trades.find((t) => t.sessionId === 'single')?.incentive,
        { regime: 'art-11-4', taxedIncomePln: 100 },
      );
      const [transfer] = await klopit.corporateActions.toArray();
      assert.ok(transfer);
      assert.equal(transfer.type, 'transfer');
      assert.equal(transfer.fromAccount, 'ibkr:U1');
      assert.equal(
        (await klopit.carryInPositions.toArray())[0]?.account,
        'ibkr:U2',
      );
      assert.equal(
        (await klopit.symbolCountryOverrides.toArray())[0]?.scope,
        'dividends',
      );
      // Derived rows are kept; staleness is what triggers the recalculation.
      assert.equal(await klopit.tradeResults.count(), 1);

      const byId = new Map(
        (await klopit.sessions.toArray()).map((s) => [s.id, s]),
      );
      for (const id of ['single', 'multi', 'accounts']) {
        const s = byId.get(id);
        assert.ok(s, id);
        assert.equal(
          isSessionStale({
            calculatedAt: s.calculatedAt,
            dataUpdatedAt: s.dataUpdatedAt,
          }),
          true,
          `${id} must be stale`,
        );
      }
      const draft = byId.get('draft');
      assert.ok(draft);
      assert.equal(
        isSessionStale({
          calculatedAt: draft.calculatedAt,
          dataUpdatedAt: draft.dataUpdatedAt,
        }),
        false,
      );
      assert.equal(draft.dataUpdatedAt?.getTime(), now.getTime());

      // One-time notice: only sessions mixing brokers / accounts.
      assert.equal(byId.get('single')?.perAccountFifoNoticePending, undefined);
      assert.equal(byId.get('draft')?.perAccountFifoNoticePending, undefined);
      assert.equal(byId.get('multi')?.perAccountFifoNoticePending, true);
      assert.equal(byId.get('accounts')?.perAccountFifoNoticePending, true);
    } finally {
      klopit.close();
    }
  });

  void it('does not flag sessions created after v16', async () => {
    const klopit = new KlopitDB(uniqueName());
    await klopit.open();
    try {
      await klopit.sessions.add({
        id: 'new',
        year: 2025,
        createdAt: new Date(),
        updatedAt: new Date(),
        files: [],
        status: 'draft',
      });
      assert.equal(
        (await klopit.sessions.get('new'))?.perAccountFifoNoticePending,
        undefined,
      );
    } finally {
      klopit.close();
    }
  });

  void it('v18 keeps every input row and sets options that match the old results', async () => {
    const dbName = uniqueName();
    const legacy = openLegacyAt(17, dbName);
    await legacy.open();
    await seedLegacy(legacy);
    const before = await dumpInput(legacy);
    legacy.close();

    const started = Date.now();
    const klopit = new KlopitDB(dbName);
    await klopit.open();
    try {
      const after = await dumpInput(klopit);
      for (const table of INPUT_BEFORE_V18) {
        if (table === 'sessions') continue;
        assert.ok(before[table].length > 0, `${table} seeded`);
        assert.deepStrictEqual(after[table], before[table], table);
      }
      assert.equal(await klopit.otherCosts.count(), 0);
      assert.equal(await klopit.tradeResults.count(), 1);

      const basis: Record<string, string> = {
        on: 'settlement-rate-only',
        off: 'trade',
        absent: 'trade',
        draft: 'settlement-rate-only',
      };
      assert.equal(after['sessions'].length, before['sessions'].length);
      const upgraded = new Map(
        (await klopit.sessions.toArray()).map((s) => [s.id, s]),
      );
      for (const old of before['sessions']) {
        const id = String(old['id']);
        const now = upgraded.get(id);
        assert.ok(now, id);
        const calculated = old['status'] === 'calculated';
        const { dataUpdatedAt } = now;
        assert.deepStrictEqual(
          now,
          {
            ...old,
            tradeDateBasis: basis[id],
            dividendCreditCap: 'treaty',
            shortBorrowFees: 'exclude',
            rulesNoticePending: true,
            ...(calculated ? { dataUpdatedAt } : {}),
          },
          id,
        );
        assert.equal(isStale(now), calculated, `${id} stale`);
        if (calculated) {
          assert.ok(dataUpdatedAt && dataUpdatedAt.getTime() >= started, id);
        }
      }
    } finally {
      klopit.close();
    }
  });

  for (const from of [16, 17]) {
    void it(`a v${String(from)} backup imports with the same values as the database upgrade`, async () => {
      const dbName = uniqueName();
      const legacy = openLegacyAt(from, dbName);
      await legacy.open();
      await seedLegacy(legacy);
      const text = JSON.stringify(
        {
          format: 'klopit-backup',
          formatVersion: 1,
          schemaVersion: from,
          exportedAt: '2026-10-20T00:00:00.000Z',
          app: { version: '1.27.0' },
          tables: await dumpInput(legacy),
        },
        function (this: Record<string, unknown>, key, value: unknown) {
          const raw = this[key];
          return raw instanceof Date ? { $date: raw.toISOString() } : value;
        },
      );
      assert.equal(text.includes('otherCosts'), false);
      legacy.close();

      const upgraded = new KlopitDB(dbName);
      const restored = new KlopitDB(uniqueName());
      await upgraded.open();
      await restored.open();
      try {
        assert.deepEqual(
          await importBackup({
            backup: parseBackup(text, restored.verno),
            database: restored,
          }),
          { legacyTimeZone: true, orphanRowCount: 0 },
        );
        const expected = await dumpInput(upgraded);
        const actual = await dumpInput(restored);
        for (const sessions of [expected['sessions'], actual['sessions']]) {
          for (const session of sessions) {
            assert.equal(isStale(session), session['status'] === 'calculated');
            // Set to the moment of the upgrade / import.
            if (session['status'] === 'calculated') {
              delete session['dataUpdatedAt'];
            }
          }
        }
        assert.deepStrictEqual(actual, expected);
      } finally {
        upgraded.close();
        restored.close();
      }
    });
  }
});

type Row = Record<string, unknown> & {
  calculatedAt?: Date;
  dataUpdatedAt?: Date;
};

const isStale = (s: {
  calculatedAt?: Date | undefined;
  dataUpdatedAt?: Date | undefined;
}): boolean =>
  isSessionStale({
    calculatedAt: s.calculatedAt,
    dataUpdatedAt: s.dataUpdatedAt,
  });

/** Every row of every input table the database has. */
async function dumpInput(db: Dexie): Promise<Record<string, Row[]>> {
  const names = INPUT.filter((name) => db.tables.some((t) => t.name === name));
  return Object.fromEntries(
    await Promise.all(
      names.map(async (name): Promise<[string, Row[]]> => [
        name,
        await db.table<Row>(name).toArray(),
      ]),
    ),
  );
}

/** Realistic v16 / v17 rows: the old switch on, off and absent, and a draft. */
async function seedLegacy(db: Dexie): Promise<void> {
  const at = new Date('2026-06-01T10:00:00.000Z');
  const sessionId = 'on';
  const session = (id: string, extra: object): object => ({
    id,
    year: 2026,
    createdAt: at,
    updatedAt: at,
    files: [{ name: 'a.csv', broker: 'ibkr', size: 1, importedAt: at }],
    status: 'calculated',
    calculatedAt: at,
    dataUpdatedAt: at,
    showDividendsInPitZg: false,
    reduceAdrFeesFromDividends: true,
    ...extra,
  });
  const row = { sessionId, symbol: 'AAPL', isin: 'US0378331005' };
  const account = 'ibkr:U1';
  const seedRows: Record<string, object[]> = {
    sessions: [
      session('on', { useSettlementDateForTradeRates: true }),
      session('off', { useSettlementDateForTradeRates: false }),
      session('absent', {}),
      {
        id: 'draft',
        year: 2026,
        createdAt: at,
        updatedAt: at,
        files: [],
        status: 'draft',
        useSettlementDateForTradeRates: true,
      },
    ],
    trades: [
      {
        ...row,
        account,
        currency: 'USD',
        datetime: at,
        type: 'sell',
        positionEffect: 'open',
        quantity: 1,
        price: 150,
        proceeds: 150,
        commission: 1,
        commissionCurrency: 'USD',
        foreignTax: 2,
        foreignTaxDate: at,
      },
    ],
    dividends: [
      { ...row, currency: 'USD', date: at, amount: 10, withholdingTax: 0 },
    ],
    withholdingTaxes: [
      { ...row, currency: 'USD', date: at, amount: -1.5, dividendId: 1 },
    ],
    carryInPositions: [
      { ...row, account, quantity: 3, year: 2025, costBasisSource: 'missing' },
    ],
    transactionFees: [
      {
        ...row,
        currency: 'USD',
        datetime: at,
        amount: 0.3,
        description: 'Borrow Fee',
      },
    ],
    creditInterests: [
      { sessionId, currency: 'USD', date: at, amount: 4, description: 'x' },
    ],
    corporateActions: [
      {
        ...row,
        account,
        type: 'merger',
        datetime: at,
        numerator: 1,
        denominator: 1,
        targetSymbol: 'NEW',
        newSharesValue: 100,
      },
    ],
    priorLosses: [
      { sessionId, year: 2023, totalLossPln: 100, alreadyDeductedPln: 10 },
    ],
    symbolCountryOverrides: [
      { sessionId, symbol: 'AAPL', country: 'IE', scope: 'dividends' },
    ],
  };
  await Promise.all(
    Object.entries(seedRows).map(([table, rows]) =>
      db.table(table).bulkAdd(rows),
    ),
  );
  await db.table('tradeResults').add({ ...row, datetime: at });
}
