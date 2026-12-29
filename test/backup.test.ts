import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';

import { installStaleHooks } from '../src/lib/db-hooks.js';
import { DERIVED_TABLES, INPUT_TABLES } from '../src/lib/db-tables.js';
import { KlopitDB } from '../src/lib/db.js';
import {
  BackupError,
  exportBackup,
  BACKUP_MAX_BYTES,
  BACKUP_MIGRATIONS,
  BACKUP_MIN_SCHEMA_VERSION,
  importBackup,
  parseBackup,
  readBackupFile,
  type BackupFile,
} from '../src/lib/services/backup.js';
import { isSessionStale } from '../src/lib/utils/stale.js';

let dbCounter = 0;
let database: KlopitDB;

beforeEach(() => {
  dbCounter += 1;
  database = new KlopitDB(`klopit_backup_${String(dbCounter)}`);
});

const d = (iso: string): Date => new Date(iso);
const sessionId = 's1';

/** One or more rows for every input table; some carry account fields. */
const SEED: Record<(typeof INPUT_TABLES)[number], object[]> = {
  sessions: [
    {
      id: 's1',
      year: 2025,
      createdAt: d('2025-01-01T10:00:00Z'),
      updatedAt: d('2025-02-01T10:00:00Z'),
      files: [
        {
          name: 'a.csv',
          broker: 'ibkr',
          size: 12,
          importedAt: d('2025-01-02T00:00:00Z'),
          sha256: 'ab12',
        },
      ],
      residencyStartDate: d('2025-03-01T00:00:00Z'),
      status: 'calculated',
      calculatedAt: d('2025-02-02T00:00:00Z'),
      dataUpdatedAt: d('2025-02-01T00:00:00Z'),
      tradeDateBasis: 'settlement',
      dividendCreditCap: 'domestic19',
      shortBorrowFees: 'deduct',
      boundarySales: 'previous-year',
      refundCreditClaimedPln: 12.5,
      importWarnings: [
        { section: 'Trades', kind: 'unknown', rowCount: 1, message: 'x' },
      ],
    },
    {
      id: 's2',
      year: 2024,
      createdAt: d('2024-01-01T10:00:00Z'),
      updatedAt: d('2024-01-01T10:00:00Z'),
      files: [],
      status: 'draft',
    },
  ],
  trades: [
    {
      sessionId,
      symbol: 'AAPL',
      type: 'buy',
      datetime: d('2025-03-03T15:30:00Z'),
      settlementDate: d('2025-03-04T00:00:00Z'),
      quantity: 1,
      price: 2,
      proceeds: 2,
      commission: 0,
      currency: 'USD',
      commissionCurrency: 'USD',
      broker: 'ibkr',
      account: 'U123',
    },
    {
      sessionId,
      symbol: 'MSFT',
      type: 'buy',
      datetime: d('2025-04-03T15:30:00Z'),
      quantity: 1,
      price: 2,
      proceeds: 2,
      commission: 0,
      currency: 'USD',
      commissionCurrency: 'USD',
      broker: 'schwab',
      account: '__unassigned__',
    },
  ],
  dividends: [
    {
      sessionId,
      symbol: 'AAPL',
      date: d('2025-05-01T00:00:00Z'),
      withholdingTax: 1,
      currency: 'USD',
      amount: 5,
      account: 'U123',
    },
  ],
  withholdingTaxes: [
    {
      sessionId,
      symbol: 'AAPL',
      date: d('2025-05-01T00:00:00Z'),
      currency: 'USD',
      amount: -1,
      purpose: 'dividend',
    },
  ],
  carryInPositions: [
    {
      sessionId,
      symbol: 'KO',
      quantity: 3,
      year: 2024,
      acquisitionDate: d('2020-01-01T00:00:00Z'),
      account: 'U123',
    },
  ],
  transactionFees: [
    {
      sessionId,
      symbol: 'AAPL',
      datetime: d('2025-03-04T00:00:00Z'),
      currency: 'USD',
      amount: 1,
      description: 'ADR fee',
    },
  ],
  creditInterests: [
    {
      sessionId,
      date: d('2025-06-01T00:00:00Z'),
      amount: 2,
      currency: 'USD',
      description: 'June',
    },
  ],
  corporateActions: [
    {
      sessionId,
      type: 'transfer',
      symbol: 'AAPL',
      datetime: d('2025-07-01T09:00:00Z'),
      account: 'U123',
      toAccount: 'U456',
      numerator: 1,
      denominator: 1,
      manual: true,
    },
    {
      sessionId,
      type: 'merger',
      symbol: 'OLD',
      datetime: d('2025-08-01T09:00:00Z'),
      mergerTreatment: 'taxable',
      numerator: 1,
      denominator: 2,
    },
  ],
  priorLosses: [
    {
      sessionId,
      year: 2023,
      totalLossPln: 100,
      alreadyDeductedPln: 0,
      method: 'one-off',
      oneOffUsed: false,
    },
  ],
  symbolCountryOverrides: [
    { sessionId, symbol: 'AAPL', country: 'US', scope: 'gains' },
  ],
  otherCosts: [
    {
      sessionId,
      kind: 'margin-interest',
      date: d('2025-09-01T00:00:00Z'),
      currency: 'USD',
      amount: 7,
      note: 'August',
    },
  ],
};

async function seed(db: KlopitDB): Promise<void> {
  for (const name of INPUT_TABLES) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- sequential seeding keeps ids deterministic
    await db.table(name).bulkAdd(SEED[name]);
  }
  await db.table('tradeResults').add({ sessionId, symbol: 'AAPL' });
  await db.table('nbpRates').add({
    id: 'USD:2025-01-02',
    currency: 'USD',
    date: '2025-01-02',
    rate: 4,
    table: 'a',
  });
}

async function dump(db: KlopitDB): Promise<Record<string, object[]>> {
  const out: Record<string, object[]> = {};
  for (const name of INPUT_TABLES) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- tables are dumped in a fixed order
    const rows = await db.table<object>(name).toArray();
    // The stale bump (and the Dexie hooks) legitimately change dataUpdatedAt.
    out[name] =
      name === 'sessions'
        ? rows.map((row) => {
            const copy: Record<string, unknown> = { ...row };
            delete copy['dataUpdatedAt'];
            return copy;
          })
        : rows;
  }
  return out;
}

async function clearAll(db: KlopitDB): Promise<void> {
  await Promise.all(
    [...INPUT_TABLES, ...DERIVED_TABLES].map((name) => db.table(name).clear()),
  );
}

const asObject = (v: unknown): object =>
  typeof v === 'object' && v !== null ? v : {};

async function importCode(text: string): Promise<string> {
  try {
    await importBackup({
      backup: parseBackup(text, database.verno),
      database,
    });
  } catch (e) {
    assert.ok(e instanceof BackupError);
    return e.code;
  }
  return 'accepted';
}

void describe('backup export / import', () => {
  void it('round-trips every input table including Date instances', async () => {
    await seed(database);
    const before = await dump(database);
    for (const name of INPUT_TABLES) {
      assert.ok(before[name].length > 0, `${name} seeded`);
    }
    const text = await exportBackup({ appVersion: '1.2.3', database });
    const parsed = JSON.parse(text) as BackupFile;
    assert.equal(parsed.format, 'klopit-backup');
    assert.equal(parsed.formatVersion, 2);
    assert.equal(parsed.schemaVersion, database.verno);
    assert.equal(parsed.app.version, '1.2.3');
    assert.deepEqual(
      Object.keys(parsed.tables).toSorted(),
      [...INPUT_TABLES].toSorted(),
    );

    await clearAll(database);
    await importBackup({ backup: parseBackup(text, database.verno), database });
    assert.deepStrictEqual(await dump(database), before);
    const [trade] = await database.trades.toArray();
    assert.ok(trade.datetime instanceof Date);
    assert.equal(await database.tradeResults.count(), 0);
    assert.equal(await database.nbpRates.count(), 0);
  });

  void it('replaces existing data on import', async () => {
    await seed(database);
    const text = await exportBackup({ appVersion: 'x', database });
    await database.table('trades').add({ sessionId, symbol: 'EXTRA' });
    await importBackup({ backup: parseBackup(text, database.verno), database });
    assert.equal(
      await database.trades.where('symbol').equals('EXTRA').count(),
      0,
    );
  });

  void it('marks calculated sessions stale after import', async () => {
    await seed(database);
    const text = await exportBackup({ appVersion: 'x', database });
    await clearAll(database);
    await importBackup({ backup: parseBackup(text, database.verno), database });
    const session = await database.sessions.get('s1');
    assert.ok(session);
    assert.ok(
      isSessionStale({
        calculatedAt: session.calculatedAt,
        dataUpdatedAt: session.dataUpdatedAt,
      }),
    );
  });

  void it('rejects wrong format, newer or older schema and corrupt JSON', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    assert.equal(await importCode('{not json'), 'corrupt');
    assert.equal(await importCode('[]'), 'format');
    assert.equal(
      await importCode(JSON.stringify({ ...good, format: 'other' })),
      'format',
    );
    assert.equal(
      await importCode(JSON.stringify({ ...good, formatVersion: 3 })),
      'formatVersion',
    );
    assert.equal(
      await importCode(
        JSON.stringify({ ...good, schemaVersion: database.verno + 1 }),
      ),
      'schemaNewer',
    );
    assert.equal(
      await importCode(
        JSON.stringify({
          ...good,
          schemaVersion: BACKUP_MIN_SCHEMA_VERSION - 1,
        }),
      ),
      'schemaOlder',
    );
    assert.equal(
      await importCode(
        JSON.stringify({ ...good, tables: { ...good.tables, trades: 'nope' } }),
      ),
      'invalid',
    );
    // Rejected imports leave existing data untouched.
    assert.equal(await database.trades.count(), 2);
  });

  void it('rejects invalid rows', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    const withTable = (name: string, rows: object[]): string =>
      JSON.stringify({ ...good, tables: { ...good.tables, [name]: rows } });
    const sessions = good.tables['sessions'] ?? [];
    const trades = good.tables['trades'] ?? [];
    const session = asObject(sessions[0]);
    const trade = asObject(trades[0]);

    assert.equal(
      await importCode(withTable('sessions', [{ ...session, id: 5 }])),
      'invalid',
      'session id must be a string',
    );
    assert.equal(
      await importCode(withTable('sessions', [session, session])),
      'invalid',
      'duplicate session ids',
    );
    assert.equal(
      await importCode(withTable('trades', [{ ...trade, quantity: 'x' }])),
      'invalid',
      'non-numeric quantity',
    );
    assert.equal(
      await importCode(withTable('trades', [{ ...trade, price: null }])),
      'invalid',
      'null price',
    );
    assert.equal(
      await importCode(
        withTable('trades', [{ ...trade, datetime: '2025-01-01' }]),
      ),
      'invalid',
      'untagged date',
    );
  });

  void it('rejects sessions whose imported files would crash the pages', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    const session = asObject((good.tables['sessions'] ?? [])[1]);
    const withSession = (row: object): string =>
      JSON.stringify({
        ...good,
        tables: { ...good.tables, sessions: [row] },
      });
    assert.equal(
      await importCode(withSession({ ...session, id: 's1' })),
      'accepted',
    );
    const file = {
      name: 'a.csv',
      broker: 'ibkr',
      size: 1,
      importedAt: { $date: '2025-01-02T00:00:00.000Z' },
    };
    for (const files of [
      undefined,
      'a.csv',
      [null],
      [{ ...file, name: undefined }],
      [{ ...file, broker: 5 }],
      [{ ...file, size: '1' }],
      [{ ...file, importedAt: '2025-01-02' }],
      [{ ...file, sha256: 5 }],
    ]) {
      assert.equal(
        // oxlint-disable-next-line eslint/no-await-in-loop -- imports share one database
        await importCode(withSession({ ...session, id: 's1', files })),
        'invalid',
        JSON.stringify(files),
      );
    }
  });

  void it('rejects unknown status, type and option values', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    const fields: [keyof typeof SEED, string, boolean][] = [
      ['sessions', 'status', true],
      ['sessions', 'tradeDateBasis', false],
      ['sessions', 'dividendCreditCap', false],
      ['sessions', 'shortBorrowFees', false],
      ['sessions', 'boundarySales', false],
      ['trades', 'type', true],
      ['withholdingTaxes', 'purpose', false],
      ['corporateActions', 'type', true],
      ['corporateActions', 'mergerTreatment', false],
      ['priorLosses', 'method', false],
      ['otherCosts', 'kind', true],
    ];
    for (const [table, field, required] of fields) {
      const change = (value: unknown): string =>
        JSON.stringify({
          ...good,
          tables: {
            ...good.tables,
            [table]: (good.tables[table] ?? []).map((row) => ({
              ...asObject(row),
              [field]: value,
            })),
          },
        });
      const label = `${table}.${field}`;
      for (const bad of ['nope', 'toString', 1]) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- imports share one database
        assert.equal(await importCode(change(bad)), 'invalid', label);
      }
      assert.equal(
        // oxlint-disable-next-line eslint/no-await-in-loop -- imports share one database
        await importCode(change(undefined)),
        required ? 'invalid' : 'accepted',
        `${label} missing`,
      );
    }
  });

  void it('drops and counts rows of missing sessions instead of rejecting the file', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    const orphan = { sessionId: 'gone', symbol: 'KO', country: 'US' };
    good.tables['symbolCountryOverrides'].push(orphan, { symbol: 'NOOWNER' });
    // Not even a valid trade: it is dropped, so it is not validated.
    good.tables['trades'].push({ sessionId: 'gone' });
    const backup = parseBackup(JSON.stringify(good), database.verno);
    assert.equal(backup.orphanRowCount, 3);
    assert.deepEqual(await importBackup({ backup, database }), {
      legacyTimeZone: false,
      orphanRowCount: 3,
    });
    assert.equal(await database.symbolCountryOverrides.count(), 1);
    assert.equal(await database.trades.count(), 2);
    assert.equal(await database.sessions.count(), 2);
  });

  void it('leaves rows of deleted sessions out of the export', async () => {
    await seed(database);
    await database.symbolCountryOverrides.add({
      sessionId: 'gone',
      symbol: 'KO',
      country: 'US',
    });
    const text = await exportBackup({ appVersion: 'x', database });
    const backup = parseBackup(text, database.verno);
    assert.equal(backup.tables['symbolCountryOverrides'].length, 1);
    assert.equal(backup.orphanRowCount, 0);
  });

  void it('requires otherCosts from v18 on', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    delete good.tables['otherCosts'];
    assert.equal(await importCode(JSON.stringify(good)), 'invalid');
  });

  void it('round-trips and validates trade foreign tax (sells only, >= 0)', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    const trade = asObject((good.tables['trades'] ?? [])[0]);
    const withTrade = (row: object): string =>
      JSON.stringify({
        ...good,
        tables: { ...good.tables, trades: [row] },
      });
    const sell = {
      ...trade,
      type: 'sell',
      foreignTax: 12.5,
      foreignTaxDate: { $date: '2025-03-05T00:00:00.000Z' },
    };
    const parsed = parseBackup(withTrade(sell), database.verno);
    const row = (parsed.tables['trades'] ?? [])[0] as Record<string, unknown>;
    assert.equal(row['foreignTax'], 12.5);
    assert.ok(row['foreignTaxDate'] instanceof Date);

    assert.equal(
      await importCode(withTrade({ ...sell, foreignTax: -1 })),
      'invalid',
      'negative foreign tax',
    );
    assert.equal(
      await importCode(withTrade({ ...sell, type: 'buy' })),
      'invalid',
      'foreign tax on a buy',
    );
    assert.equal(
      await importCode(withTrade({ ...sell, foreignTaxDate: '2025-03-05' })),
      'invalid',
      'untagged foreign tax date',
    );
  });

  void it('rejects malformed date tags and invalid dates', async () => {
    await seed(database);
    await database.trades.update(1, {
      datetime: new Date(2025, 2, 3, 15, 30, 5, 7),
    });
    const text = await exportBackup({ appVersion: 'x', database });
    const tag = '{"$local":"2025-03-03T15:30:05.007"}';
    assert.ok(text.includes(tag));
    for (const bad of [
      '{"$local":"garbage"}',
      '{"$local":"2025-13-01T00:00:00.000"}',
      '{"$local":"2025-02-31T00:00:00.000"}',
      '{"$local":"2025-03-03T24:00:00.000"}',
      '{"$local":"2025-03-03T15:60:00.000"}',
      '{"$local":"2025-03-03T15:30:05.007Z"}',
      '{"$local":null}',
      '{"$date":"garbage"}',
      '{"$date":"2025-13-45T99:00:00.000Z"}',
      '{"$date":null}',
      '{"$date":5}',
    ]) {
      assert.equal(
        // oxlint-disable-next-line eslint/no-await-in-loop -- imports share one database
        await importCode(text.replace(tag, bad)),
        'invalid',
        bad,
      );
    }
    // Objects that merely contain a tag next to other keys are left alone.
    assert.equal(
      JSON.stringify(
        parseBackup(
          text.replace(
            '"files":[]',
            '"files":[],"extra":{"$local":"x","other":1}',
          ),
          database.verno,
        ).tables['sessions'][1],
      ).includes('"other":1'),
      true,
    );
  });

  void it('round-trips unusual years', async () => {
    await seed(database);
    const early = new Date(2025, 0, 2);
    early.setFullYear(26);
    const late = new Date(20255, 0, 2, 3, 4);
    await database.trades.update(1, { datetime: early });
    await database.trades.update(2, { datetime: late });
    const text = await exportBackup({ appVersion: 'x', database });
    const rows = parseBackup(text, database.verno).tables['trades'];
    assert.deepEqual(
      rows.map((row) => (row as { datetime: Date }).datetime.getTime()),
      [early.getTime(), late.getTime()],
    );
  });

  void it('refuses to export an invalid date', async () => {
    await seed(database);
    await database.table('trades').add({
      sessionId,
      symbol: 'BAD',
      datetime: new Date(NaN),
      quantity: 1,
      price: 1,
      proceeds: 1,
      commission: 0,
    });
    await assert.rejects(
      exportBackup({ appVersion: 'x', database }),
      (e: unknown) => e instanceof BackupError && e.code === 'exportInvalid',
    );
  });

  void it('exports only what can be imported: null optional numbers are dropped, required ones refused', async () => {
    await seed(database);
    await database.table('sessions').update('s1', {
      refundCreditClaimedPln: null,
      tradeDateBasis: null,
    });
    await database.trades.update(1, { foreignTax: NaN });
    const text = await exportBackup({ appVersion: 'x', database });
    await importBackup({ backup: parseBackup(text, database.verno), database });
    const session = await database.sessions.get('s1');
    assert.ok(session);
    assert.equal('refundCreditClaimedPln' in session, false);
    assert.equal('tradeDateBasis' in session, false);
    assert.equal('foreignTax' in (await database.trades.toArray())[0], false);

    await database.priorLosses.toCollection().modify({ totalLossPln: NaN });
    await assert.rejects(
      exportBackup({ appVersion: 'x', database }),
      (e: unknown) =>
        e instanceof BackupError &&
        e.code === 'exportInvalid' &&
        e.message.includes('totalLossPln'),
    );
  });

  void it('rejects row ids that would exhaust the key generator', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    const withId = (id: unknown): string =>
      JSON.stringify({
        ...good,
        tables: {
          ...good.tables,
          trades: [{ ...asObject(good.tables['trades'][0]), id }],
        },
      });
    for (const id of [
      Number.MAX_SAFE_INTEGER,
      2 ** 31,
      0,
      -1,
      1.5,
      '7',
      null,
    ]) {
      assert.equal(
        // oxlint-disable-next-line eslint/no-await-in-loop -- imports share one database
        await importCode(withId(id)),
        'invalid',
        String(id),
      );
    }
    assert.equal(await importCode(withId(undefined)), 'accepted');
    assert.equal(await importCode(withId(2 ** 31 - 1)), 'accepted');
    await database.table('trades').add({ sessionId, symbol: 'NEXT' });
  });

  void it('rejects a file without any session instead of erasing the data', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    good.tables['sessions'] = [];
    assert.equal(await importCode(JSON.stringify(good)), 'invalid');
    assert.equal(await database.trades.count(), 2);

    // An export of an empty database is still a valid backup.
    await clearAll(database);
    const empty = await exportBackup({ appVersion: 'x', database });
    assert.equal(await importCode(empty), 'accepted');
  });

  void it('rejects values of the wrong type', async () => {
    await seed(database);
    const good = JSON.parse(
      await exportBackup({ appVersion: 'x', database }),
    ) as BackupFile;
    const change = (table: string, fields: object): string =>
      JSON.stringify({
        ...good,
        tables: {
          ...good.tables,
          [table]: good.tables[table].map((row) => ({
            ...asObject(row),
            ...fields,
          })),
        },
      });
    const bad: [string, object][] = [
      ['sessions', { importWarnings: [null] }],
      ['sessions', { importWarnings: 'x' }],
      ['sessions', { importWarnings: [{ section: 'Trades' }] }],
      ['sessions', { reduceAdrFeesFromDividends: 'false' }],
      ['trades', { symbol: 5 }],
      ['trades', { symbol: undefined }],
      ['trades', { currency: undefined }],
      ['otherCosts', { amount: -5 }],
      ['corporateActions', { numerator: 'x' }],
      ['corporateActions', { denominator: undefined }],
      ['priorLosses', { oneOffUsed: 'false' }],
      ['symbolCountryOverrides', { country: 1 }],
    ];
    for (const [table, fields] of bad) {
      assert.equal(
        // oxlint-disable-next-line eslint/no-await-in-loop -- imports share one database
        await importCode(change(table, fields)),
        'invalid',
        `${table} ${JSON.stringify(fields)}`,
      );
    }
    // The Data page stores 0 for a cleared split field.
    assert.equal(
      await importCode(change('corporateActions', { denominator: 0 })),
      'accepted',
    );
  });

  void it('keeps a restored session stale when it was calculated "in the future"', async () => {
    installStaleHooks(database);
    await seed(database);
    await database.sessions.update('s1', {
      calculatedAt: new Date(Date.now() + 6 * 3_600_000),
    });
    const text = await exportBackup({ appVersion: 'x', database });
    await importBackup({ backup: parseBackup(text, database.verno), database });
    // The hooks bump `dataUpdatedAt` after the import has committed.
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    const session = await database.sessions.get('s1');
    assert.ok(session?.calculatedAt);
    assert.ok(session.calculatedAt.getTime() < Date.now());
    assert.ok(
      isSessionStale({
        calculatedAt: session.calculatedAt,
        dataUpdatedAt: session.dataUpdatedAt,
      }),
    );
  });

  void it('rejects files over the size limit before reading them', async () => {
    const big = {
      size: BACKUP_MAX_BYTES + 1,
      text: () => Promise.reject(new Error('read')),
    };
    await assert.rejects(
      readBackupFile(big as unknown as Blob, database.verno),
      (e: unknown) => e instanceof BackupError && e.code === 'tooLarge',
    );
  });

  void it('has a backup migration for every version after the minimum', () => {
    for (let v = BACKUP_MIN_SCHEMA_VERSION + 1; v <= database.verno; v++) {
      assert.equal(
        typeof BACKUP_MIGRATIONS[v],
        'function',
        `database v${String(v)} needs a BACKUP_MIGRATIONS entry in src/lib/services/backup.ts (identity if row shapes are unchanged)`,
      );
    }
  });

  void it('migrates older supported backups up to the current version', () => {
    const migrations = BACKUP_MIGRATIONS as Record<number, unknown>;
    const next = database.verno + 1;
    migrations[next] = (t: Record<string, object[]>) => ({
      ...t,
      trades: (t['trades'] ?? []).map((r) => ({ ...r, migrated: true })),
    });
    try {
      const raw = {
        format: 'klopit-backup',
        formatVersion: 2,
        schemaVersion: database.verno,
        tables: Object.fromEntries(
          INPUT_TABLES.map((n) => [n, [] as object[]]),
        ),
      };
      const parsed = parseBackup(JSON.stringify(raw), next);
      assert.equal(parsed.schemaVersion, next);
      assert.equal(
        parseBackup(JSON.stringify({ ...raw, schemaVersion: next }), next)
          .schemaVersion,
        next,
      );
    } finally {
      delete migrations[next];
    }
  });

  void it('classifies every table of db.ts as input or derived', () => {
    const declared = database.tables.map((t) => t.name).toSorted();
    const classified = [...INPUT_TABLES, ...DERIVED_TABLES].toSorted();
    assert.deepEqual(
      declared,
      classified,
      'New table detected: add it to INPUT_TABLES or DERIVED_TABLES in db-tables.ts (backup export/import depends on it).',
    );
  });
});

const wht = (id: number, dividendId: unknown) => ({
  sessionId,
  symbol: 'AAPL',
  currency: 'USD',
  date: { $date: '2025-05-01T00:00:00.000Z' },
  amount: -1,
  dividendId,
  id,
});

async function roundTrip(
  mutate: (tables: Record<string, object[]>) => void,
): Promise<{ dividendId?: unknown }[]> {
  await seed(database);
  const file = JSON.parse(
    await exportBackup({ appVersion: 't', database }),
  ) as BackupFile;
  mutate(file.tables as Record<string, object[]>);
  await clearAll(database);
  await importBackup({
    backup: parseBackup(JSON.stringify(file), database.verno),
    database,
  });
  return database.withholdingTaxes.toArray();
}

void describe('backup withholding dividend links (plan 14)', () => {
  void it('keeps a valid dividendId through export and import', async () => {
    const [div] = await (async () => {
      await seed(database);
      return database.dividends.toArray();
    })();
    await database.withholdingTaxes.update(1, { dividendId: div.id });
    const text = await exportBackup({ appVersion: 't', database });
    await clearAll(database);
    await importBackup({ backup: parseBackup(text, database.verno), database });
    const [row] = await database.withholdingTaxes.toArray();
    assert.equal(row.dividendId, div.id);
  });

  void it('drops a dangling dividendId', async () => {
    const rows = await roundTrip((t) => {
      t['withholdingTaxes'] = [wht(1, 999)];
    });
    assert.equal(rows.length, 1);
    assert.equal('dividendId' in rows[0], false);
  });

  void it("drops a dividendId pointing to another session's dividend", async () => {
    const rows = await roundTrip((t) => {
      t['dividends'].push({
        sessionId: 's2',
        symbol: 'AAPL',
        date: { $date: '2025-05-01T00:00:00.000Z' },
        currency: 'USD',
        amount: 5,
        withholdingTax: 0,
        id: 50,
      });
      t['withholdingTaxes'] = [wht(1, 50)];
    });
    assert.equal('dividendId' in rows[0], false);
  });

  void it('rejects a non-numeric dividendId and imports old backups unchanged', async () => {
    await seed(database);
    const file = JSON.parse(
      await exportBackup({ appVersion: 't', database }),
    ) as BackupFile;
    assert.equal(
      'dividendId' in (file.tables['withholdingTaxes'][0] as object),
      false,
    );
    file.tables['withholdingTaxes'] = [wht(1, 'x')];
    assert.equal(await importCode(JSON.stringify(file)), 'invalid');
  });
});

const moduleUrl = (path: string): string =>
  JSON.stringify(new URL(path, import.meta.url).href);

/** Runs `script` in its own process, because `TZ` is fixed per process. */
function runInZone(tz: string, script: string, input = ''): string {
  const prelude = `
    await import('fake-indexeddb/auto');
    const { readFileSync } = await import('node:fs');
    const { KlopitDB } = await import(${moduleUrl('../src/lib/db.ts')});
    const { exportBackup, importBackup, parseBackup } =
      await import(${moduleUrl('../src/lib/services/backup.ts')});
    const database = new KlopitDB('klopit_backup_zone');
  `;
  return execFileSync(
    process.execPath,
    [
      '--no-warnings',
      '--import',
      '@oxc-node/core/register',
      '--input-type=module',
      '--eval',
      prelude + script,
    ],
    { env: { ...process.env, TZ: tz }, input, encoding: 'utf8' },
  );
}

const EXPORT_SCRIPT = `
  await database.sessions.add({
    id: 's1', year: 2026, createdAt: new Date(), updatedAt: new Date(),
    files: [], status: 'calculated',
    calculatedAt: new Date('2026-06-01T23:00:00.000Z'),
  });
  await database.trades.add({
    sessionId: 's1', symbol: 'AAPL', type: 'sell', currency: 'USD',
    datetime: new Date(2026, 11, 31, 23, 30),
    settlementDate: new Date(2027, 0, 4),
    quantity: 1, price: 1, proceeds: 1, commission: 0,
    commissionCurrency: 'USD',
  });
  process.stdout.write(await exportBackup({ appVersion: 'x', database }));
`;

const IMPORT_SCRIPT = `
  const text = readFileSync(0, 'utf8');
  const result = await importBackup({
    backup: parseBackup(text, database.verno), database,
  });
  const [trade] = await database.trades.toArray();
  const [session] = await database.sessions.toArray();
  const local = (d) => [
    d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(),
  ];
  process.stdout.write(JSON.stringify({
    ...result,
    calculatedAt: session.calculatedAt,
    datetime: local(trade.datetime),
    settlementDate: local(trade.settlementDate),
  }));
`;

void describe('backup across time zones', () => {
  void it('keeps the calendar date and time of a year-end sale (format 2)', () => {
    const text = runInZone('America/New_York', EXPORT_SCRIPT);
    assert.deepEqual(
      JSON.parse(runInZone('Europe/Warsaw', IMPORT_SCRIPT, text)),
      {
        legacyTimeZone: false,
        orphanRowCount: 0,
        datetime: [2026, 12, 31, 23, 30],
        settlementDate: [2027, 1, 4, 0, 0],
        // A point in time, not a calendar date: unchanged.
        calculatedAt: '2026-06-01T23:00:00.000Z',
      },
    );
  });

  void it('reads format 1 as instants and says so', () => {
    const file = JSON.parse(
      runInZone('America/New_York', EXPORT_SCRIPT),
    ) as BackupFile;
    const [trade] = file.tables['trades'] as Record<string, unknown>[];
    trade['datetime'] = { $date: '2027-01-01T04:30:00.000Z' };
    trade['settlementDate'] = { $date: '2027-01-04T05:00:00.000Z' };
    const text = JSON.stringify({ ...file, formatVersion: 1 });
    const inZone = (tz: string): unknown =>
      JSON.parse(runInZone(tz, IMPORT_SCRIPT, text));
    assert.deepEqual(inZone('America/New_York'), {
      legacyTimeZone: true,
      orphanRowCount: 0,
      datetime: [2026, 12, 31, 23, 30],
      settlementDate: [2027, 1, 4, 0, 0],
      calculatedAt: '2026-06-01T23:00:00.000Z',
    });
    // The loss of the date that the warning is about.
    assert.deepEqual(inZone('Europe/Warsaw'), {
      legacyTimeZone: true,
      orphanRowCount: 0,
      datetime: [2027, 1, 1, 5, 30],
      settlementDate: [2027, 1, 4, 6, 0],
      calculatedAt: '2026-06-01T23:00:00.000Z',
    });
  });
});

void it('the settings page keeps the parsed backup out of deep reactive state', () => {
  // IndexedDB cannot clone $state proxies: restoring failed with DataCloneError.
  const page = readFileSync(
    new URL('../src/routes/settings/+page.svelte', import.meta.url),
    'utf8',
  );
  assert.match(page, /let pendingBackup: [^=]+= \$state\.raw\(null\)/);
});
