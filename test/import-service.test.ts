import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';

import type { BrokerId } from '../src/core/types.js';

(globalThis as unknown as { $state: <T>(value: T) => T }).$state = (value) =>
  value;

const [
  { db },
  { INPUT_TABLES },
  { ImportError, importFile },
  { importFiles },
  { createSession, deleteSession },
  { ibiDefinition, parseIbiText },
  { overwriteGetLocale },
] = await Promise.all([
  import('../src/lib/db.js'),
  import('../src/lib/db-tables.js'),
  import('../src/lib/services/import.js'),
  import('../src/lib/services/import-files.js'),
  import('../src/lib/services/session.js'),
  import('../src/core/parsers/ibi/index.js'),
  import('../src/lib/paraglide/runtime.js'),
]);

const STATEMENT = [
  'Statement,Header,Field Name,Field Value',
  'Statement,Data,BrokerName,Interactive Brokers Ireland Limited',
  'Statement,Data,Period,"January 1, 2026 - December 31, 2026"',
];
const TRADES_HEADER =
  'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee';
const BUY =
  'Trades,Data,Order,Stocks,USD,AAPL,"2026-03-02, 10:30:00",10,100,100,-1000,-1';
const SELL =
  'Trades,Data,Order,Stocks,USD,AAPL,"2026-06-01, 10:30:00",-10,150,150,1500,-1';

function csv(...lines: string[]): string {
  return [...STATEMENT, ...lines].join('\n');
}

async function importText(args: {
  sessionId: string;
  text: string;
  name?: string;
  brokerId?: BrokerId;
}) {
  const name = args.name ?? 'statement.csv';
  return importFile({
    sessionId: args.sessionId,
    brokerId: args.brokerId ?? 'ibkr',
    fileName: name,
    fileSize: args.text.length,
    file: new File([args.text], name),
  });
}

/** The import UI passes a FileList; it is only iterated. */
async function importFilesFromUi(args: {
  sessionId: string;
  brokerId: BrokerId;
  files: File[];
}) {
  return importFiles({
    ...args,
    files: args.files as unknown as FileList,
  });
}

async function inputRowCount(): Promise<number> {
  const counts = await Promise.all(
    INPUT_TABLES.filter((name) => name !== 'sessions').map(async (name) =>
      db.table(name).count(),
    ),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

function refusal(code: string) {
  return (err: unknown): boolean =>
    err instanceof ImportError && err.code === code;
}

void describe('importFile', () => {
  afterEach(async () => {
    mock.restoreAll();
    overwriteGetLocale(() => 'en');
    await Promise.all(INPUT_TABLES.map(async (name) => db.table(name).clear()));
  });

  void it('refuses a file whose content is already in the session', async () => {
    const session = await createSession({ year: 2026 });
    const text = csv(TRADES_HEADER, BUY, SELL);
    await importText({ sessionId: session.id, text });
    await assert.rejects(
      importText({ sessionId: session.id, text, name: 'renamed.csv' }),
      refusal('duplicate-file'),
    );

    assert.equal(await db.trades.count(), 2);
    const stored = await db.sessions.get(session.id);
    assert.equal(stored?.files.length, 1);
    assert.match(stored.files[0]?.sha256 ?? '', /^[0-9a-f]{64}$/);

    // The content decides, not the name; and another session is separate.
    await importText({
      sessionId: session.id,
      text: csv(TRADES_HEADER, BUY.replace('AAPL', 'MSFT')),
    });
    assert.equal(await db.trades.count(), 3);
    const other = await createSession({ year: 2026 });
    await importText({ sessionId: other.id, text });
    assert.equal(await db.trades.count(), 5);
  });

  void it('tells the user about the duplicate in their language', async () => {
    const session = await createSession({ year: 2026 });
    const text = csv(TRADES_HEADER, BUY);
    overwriteGetLocale(() => 'pl');
    const [first, second] = await importFilesFromUi({
      sessionId: session.id,
      brokerId: 'ibkr',
      files: [new File([text], 'a.csv'), new File([text], 'b.csv')],
    });
    assert.equal(first.success, true);
    assert.equal(second.success, false);
    assert.equal(
      second.message,
      'Nie zaimportowano b.csv: w tej sesji jest już plik o tej samej treści.',
    );
    assert.equal(await db.trades.count(), 1);
  });

  void it('compares rows when an older record has no hash', async () => {
    const session = await createSession({ year: 2026 });
    // Two equal fills in one file are two trades.
    const text = csv(TRADES_HEADER, BUY, BUY, SELL);
    await importText({ sessionId: session.id, text });
    assert.equal(await db.trades.count(), 3);
    await db.sessions.update(session.id, {
      files: [
        { name: 'old.csv', broker: 'ibkr', size: 1, importedAt: new Date() },
      ],
    });

    await assert.rejects(
      importText({ sessionId: session.id, text: `${text}\n` }),
      refusal('duplicate-rows'),
    );
    const [refused] = await importFilesFromUi({
      sessionId: session.id,
      brokerId: 'ibkr',
      files: [new File([text], 'again.csv')],
    });
    assert.match(refused.message, /^again\.csv was not imported: its rows/);
    assert.equal(await db.trades.count(), 3);

    // A third equal fill is not in the session yet.
    await importText({
      sessionId: session.id,
      text: csv(TRADES_HEADER, BUY, BUY, BUY),
    });
    assert.equal(await db.trades.count(), 6);
  });

  void it('compares the other rows of a file without income', async () => {
    const importOld = async (text: string) => {
      const session = await createSession({ year: 2026 });
      await importText({ sessionId: session.id, text });
      await db.sessions.update(session.id, {
        files: [
          { name: 'old.csv', broker: 'ibkr', size: 1, importedAt: new Date() },
        ],
      });
      return session.id;
    };
    const actions = readFileSync(
      join(import.meta.dirname, 'fixtures', 'ib', 'corporate-actions.csv'),
      'utf8',
    );
    let sessionId = await importOld(actions);
    assert.equal(await db.corporateActions.count(), 3);
    // What the user filled in later does not make it another file.
    await db.corporateActions.toCollection().modify({
      mergerTreatment: 'taxable',
      newSharesValue: 1500,
    });
    await assert.rejects(
      importText({ sessionId, text: actions }),
      refusal('duplicate-rows'),
    );
    assert.equal(await db.corporateActions.count(), 3);

    const HEADER =
      'Mark-to-Market Performance Summary,Header,Asset Category,Symbol,Prior Quantity,Current Quantity';
    const AAPL = 'Mark-to-Market Performance Summary,Data,Stocks,AAPL,25,30';
    sessionId = await importOld(csv(HEADER, AAPL));
    await assert.rejects(
      importText({ sessionId, text: csv(HEADER, AAPL) }),
      refusal('duplicate-rows'),
    );
    assert.equal(await db.carryInPositions.count(), 1);
    await importText({
      sessionId,
      text: csv(HEADER, AAPL, AAPL.replace('AAPL', 'MSFT')),
    });
    assert.equal(await db.carryInPositions.count(), 3);
  });

  void it('does not compare rows when every record has a hash', async () => {
    const session = await createSession({ year: 2026 });
    await importText({
      sessionId: session.id,
      text: csv(TRADES_HEADER, BUY, SELL),
    });
    // Another export, for example of a second account with an equal fill.
    await importText({ sessionId: session.id, text: csv(TRADES_HEADER, BUY) });
    assert.equal(await db.trades.count(), 3);
  });

  void it('imports the same file once when two imports race', async () => {
    const session = await createSession({ year: 2026 });
    const text = csv(TRADES_HEADER, BUY);
    const outcomes = await Promise.allSettled([
      importText({ sessionId: session.id, text }),
      importText({ sessionId: session.id, text }),
    ]);
    assert.deepEqual(outcomes.map((o) => o.status).toSorted(), [
      'fulfilled',
      'rejected',
    ]);
    assert.equal(await db.trades.count(), 1);
  });

  void it('leaves no rows when the session is deleted while the file is parsed', async () => {
    const session = await createSession({ year: 2026 });
    const text = csv(TRADES_HEADER, BUY);
    const file = new File([text], 'statement.csv');
    mock.method(file, 'arrayBuffer', async () => {
      await deleteSession({ id: session.id });
      return new TextEncoder().encode(text).buffer;
    });
    const [result] = await importFilesFromUi({
      sessionId: session.id,
      brokerId: 'ibkr',
      files: [file],
    });
    assert.equal(result.success, false);
    assert.match(result.message, /session no longer exists/);
    assert.equal(await inputRowCount(), 0);
    assert.equal(await db.sessions.count(), 0);
  });

  void it('stores nothing when one of the writes fails', async () => {
    const session = await createSession({ year: 2026 });
    mock.method(db.carryInPositions, 'bulkAdd', () =>
      Promise.reject(new Error('disk full')),
    );
    await assert.rejects(
      importText({
        sessionId: session.id,
        text: csv(TRADES_HEADER, BUY, 'Foobar,Data,x'),
      }),
      /disk full/,
    );
    assert.equal(await inputRowCount(), 0);
    const stored = await db.sessions.get(session.id);
    assert.deepEqual(stored?.files, []);
    assert.equal(stored.importWarnings, undefined);
    assert.equal(stored.brokerCountry, undefined);
  });

  void it('reports a sale without proceeds instead of importing it as 0', async () => {
    const session = await createSession({ year: 2026 });
    const result = await importText({
      sessionId: session.id,
      text: csv(TRADES_HEADER, BUY, SELL.replace(',1500,', ',--,')),
    });
    assert.equal(result.tradeCount, 1);
    assert.equal(result.skippedRows.length, 1);
    assert.equal(result.skippedRows[0]?.kind, 'parse-failure');

    const stored = await db.sessions.get(session.id);
    assert.equal(stored?.brokerCountry, 'IE');
    assert.deepEqual(
      stored.importWarnings?.map(({ kind, rowCount, code, params }) => ({
        kind,
        rowCount,
        code,
        params,
      })),
      [
        {
          kind: 'parse-failure',
          rowCount: 1,
          code: undefined,
          params: undefined,
        },
        {
          kind: 'parse-failure',
          rowCount: 0,
          code: 'row-unreadable',
          params: { symbol: 'AAPL', fields: 'Proceeds' },
        },
      ],
    );
  });

  void it('stores notes from the parser, not only skipped rows', async () => {
    const session = await createSession({ year: 2026 });
    const accounts = [
      'Account Information,Data,Account,U1111111',
      'Account Information,Data,Account,U2222222',
    ];
    const result = await importText({
      sessionId: session.id,
      text: csv(...accounts, TRADES_HEADER, BUY),
    });
    assert.deepEqual(
      result.warnings.map((w) => w.code),
      ['account-attributed'],
    );
    const stored = await db.sessions.get(session.id);
    assert.deepEqual(stored?.importWarnings, result.warnings);
  });

  void it('marks a calculated session stale when a file only has unreadable rows', async () => {
    const session = await createSession({ year: 2026 });
    const calculatedAt = new Date(2026, 0, 1);
    await db.sessions.update(session.id, {
      calculatedAt,
      dataUpdatedAt: calculatedAt,
    });
    await importText({
      sessionId: session.id,
      text: csv(TRADES_HEADER, SELL.replace(',1500,', ',--,')),
    });
    const stored = await db.sessions.get(session.id);
    assert.ok(stored?.dataUpdatedAt && stored.dataUpdatedAt > calculatedAt);
  });

  void it('treats an IBI PDF without its fields as an error and says what is missing', async () => {
    const session = await createSession({ year: 2026 });
    mock.method(ibiDefinition, 'parse', () =>
      Promise.resolve(
        parseIbiText({
          text: 'Sale of Trustee Shares Activity Statement\nCompany: ACME',
        }),
      ),
    );
    const [result] = await importFilesFromUi({
      sessionId: session.id,
      brokerId: 'ibi',
      files: [new File(['%PDF'], 'rsu.pdf')],
    });
    assert.equal(result.success, false);
    assert.match(result.message, /rsu\.pdf was not imported/);
    assert.equal(result.warnings[0]?.code, 'fields-missing');
    const fields = result.warnings[0].params?.['fields'];
    assert.match(String(fields), /Grant Date, Execution Date/);
    const stored = await db.sessions.get(session.id);
    assert.deepEqual(stored?.files, []);
  });

  void it('treats a Schwab file without usable rows as an error', async () => {
    const session = await createSession({ year: 2025 });
    const text = readFileSync(
      join(
        import.meta.dirname,
        'fixtures',
        'schwab',
        'individual-transactions.csv',
      ),
      'utf-8',
    );
    await assert.rejects(
      importText({ sessionId: session.id, text, brokerId: 'schwab' }),
      refusal('no-rows'),
    );
  });

  void it('accepts an IBKR statement of a year without activity', async () => {
    const session = await createSession({ year: 2026 });
    const result = await importText({ sessionId: session.id, text: csv() });
    assert.equal(result.tradeCount, 0);
    assert.equal((await db.sessions.get(session.id))?.files.length, 1);
    // A file for another broker has no statement period either.
    await assert.rejects(
      importText({ sessionId: session.id, text: 'Date,Action\n1,Sale' }),
      refusal('no-rows'),
    );
  });
});
