import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Dexie } from 'dexie';

import { closeOnUpgrade } from '../src/lib/db-hooks.js';
import { KlopitDB } from '../src/lib/db.js';

/**
 * Integration test: `KlopitDB` must be openable against a database previously
 * created at an earlier schema version. Regression guard for "NotFoundError
 * Table creditInterests not part of transaction", caused by v7's upgrade
 * iterating `tx.storeNames`, which reflected the _final_ (v9) schema including
 * stores that v8 adds later — v7's upgrade ran before those stores were
 * physically created, and `clear()` threw.
 */
void describe('KlopitDB schema upgrade', () => {
  void it('opens without error when upgrading from a v6 database (no creditInterests yet)', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

    // Seed a legacy database at the v6 schema (priorLosses added, no
    // creditInterests). This mirrors the state a user had before v7+
    // shipped. Only the minimum set of stores needed for the test —
    // anything missing would just be empty after the upgrade anyway.
    const legacy = new Dexie(dbName);
    legacy.version(1).stores({
      sessions: 'id, year',
      trades: '++id, sessionId, symbol, datetime',
      dividends: '++id, sessionId, symbol, date',
      corporateActions: '++id, sessionId, datetime',
      tradeResults: '++id, sessionId, symbol, datetime',
      dividendResults: '++id, sessionId, symbol, date',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    });
    legacy.version(2).stores({
      withholdingTaxes: '++id, sessionId, symbol, date',
      carryInPositions: '++id, sessionId, symbol',
      transactionFees: '++id, sessionId, symbol, datetime',
    });
    legacy.version(3).stores({
      symbolCountryOverrides: '++id, sessionId, symbol',
    });
    legacy.version(4).stores({ sessions: 'id, year' });
    legacy.version(6).stores({
      priorLosses: '++id, sessionId, year, [sessionId+year]',
    });
    await legacy.open();
    await legacy.table('sessions').add({
      id: 'legacy-session',
      year: 2024,
      createdAt: new Date(),
      updatedAt: new Date(),
      files: [],
      status: 'draft',
    });
    legacy.close();

    // Re-open with the production `KlopitDB` class against the same DB
    // name. All upgrades (v7 wipe, v8 add credit-interest tables, v9
    // broker-id rename) must run without leaving the DB closed.
    const klopit = new KlopitDB(dbName);
    await klopit.open();
    const sessions = await klopit.sessions.toArray();
    // v7 wipes the DB, so the legacy session is gone — expected behaviour.
    assert.equal(sessions.length, 0);
    klopit.close();
  });

  void it('allows adding a session after upgrading from v6 (no DatabaseClosedError)', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

    const legacy = new Dexie(dbName);
    legacy.version(1).stores({
      sessions: 'id, year',
      trades: '++id, sessionId, symbol, datetime',
      dividends: '++id, sessionId, symbol, date',
      corporateActions: '++id, sessionId, datetime',
      tradeResults: '++id, sessionId, symbol, datetime',
      dividendResults: '++id, sessionId, symbol, date',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    });
    legacy.version(6).stores({
      priorLosses: '++id, sessionId, year, [sessionId+year]',
    });
    await legacy.open();
    legacy.close();

    const klopit = new KlopitDB(dbName);
    await klopit.open();
    await klopit.sessions.add({
      id: 'post-upgrade-session',
      year: 2025,
      createdAt: new Date(),
      updatedAt: new Date(),
      files: [],
      status: 'draft',
    });
    const rows = await klopit.sessions.toArray();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, 'post-upgrade-session');
    klopit.close();
  });

  void it('clears stale derived tax tables when upgrading from v11 to v12', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

    const legacy = new Dexie(dbName);
    legacy.version(1).stores({
      sessions: 'id, year',
      trades: '++id, sessionId, symbol, datetime',
      dividends: '++id, sessionId, symbol, date',
      corporateActions: '++id, sessionId, datetime',
      tradeResults: '++id, sessionId, symbol, datetime',
      dividendResults: '++id, sessionId, symbol, date',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    });
    legacy.version(2).stores({
      withholdingTaxes: '++id, sessionId, symbol, date',
      carryInPositions: '++id, sessionId, symbol',
      transactionFees: '++id, sessionId, symbol, datetime',
    });
    legacy.version(3).stores({
      symbolCountryOverrides: '++id, sessionId, symbol',
    });
    legacy.version(4).stores({ sessions: 'id, year' });
    legacy.version(6).stores({
      priorLosses: '++id, sessionId, year, [sessionId+year]',
    });
    legacy.version(8).stores({
      creditInterests: '++id, sessionId, date',
      creditInterestResults: '++id, sessionId, date',
    });
    legacy.version(10).stores({
      trades:
        '++id, sessionId, symbol, datetime, [sessionId+symbol], [sessionId+symbol+isin]',
      dividends:
        '++id, sessionId, symbol, date, [sessionId+symbol], [sessionId+symbol+isin]',
    });
    legacy.version(11).stores({
      sessions: 'id, year',
    });
    await legacy.open();
    await legacy.table('sessions').add({
      id: 'legacy-session',
      year: 2024,
      createdAt: new Date(),
      updatedAt: new Date(),
      files: [],
      status: 'calculated',
      calculatedAt: new Date('2025-04-01T00:00:00.000Z'),
      includeAllInPitZg: true,
    });
    await legacy.table('taxSummaries').put({
      sessionId: 'legacy-session',
      year: 2024,
      totalProceedsPln: 0,
      totalCostPln: 0,
      capitalGainPln: 0,
      capitalGainTaxPln: 0,
      totalDividendsPln: 100,
      totalWithholdingPln: 15,
      totalDeductibleWithholdingPln: 15,
      dividendTaxOwedPln: 4,
      totalCreditInterestPln: 0,
      totalCreditInterestForeignTaxPln: 0,
      capitalGainAfterLcfPln: 0,
      capitalGainTaxPostLcfPln: 0,
      pit38: {},
      pitZg: [{ country: 'US' }],
    });
    await legacy.table('tradeResults').add({
      sessionId: 'legacy-session',
      symbol: 'AAPL',
      datetime: new Date(),
      type: 'sell',
    });
    await legacy.table('dividendResults').add({
      sessionId: 'legacy-session',
      symbol: 'AAPL',
      date: new Date(),
    });
    legacy.close();

    const klopit = new KlopitDB(dbName);
    await klopit.open();

    assert.equal(await klopit.taxSummaries.count(), 0);
    assert.equal(await klopit.tradeResults.count(), 0);
    assert.equal(await klopit.dividendResults.count(), 0);
    assert.equal(await klopit.creditInterestResults.count(), 0);

    const upgradedSession = await klopit.sessions.get('legacy-session');
    assert.ok(upgradedSession);
    assert.equal(upgradedSession.status, 'draft');
    assert.equal(upgradedSession.calculatedAt, undefined);
    assert.equal(upgradedSession.includeAllInPitZg, undefined);
    assert.equal(upgradedSession.showDividendsInPitZg, false);

    klopit.close();
  });

  void it('v14 preserves source tables, backfills carry-in ISIN and invalidates results', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

    // Seed a v13 database by opening a KlopitDB-shaped schema up to v13.
    const legacy = new Dexie(dbName);
    legacy.version(1).stores({
      sessions: 'id, year',
      trades: '++id, sessionId, symbol, datetime',
      dividends: '++id, sessionId, symbol, date',
      corporateActions: '++id, sessionId, datetime',
      tradeResults: '++id, sessionId, symbol, datetime',
      dividendResults: '++id, sessionId, symbol, date',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    });
    legacy.version(2).stores({
      withholdingTaxes: '++id, sessionId, symbol, date',
      carryInPositions: '++id, sessionId, symbol',
      transactionFees: '++id, sessionId, symbol, datetime',
    });
    legacy.version(3).stores({
      symbolCountryOverrides: '++id, sessionId, symbol',
    });
    legacy.version(6).stores({
      priorLosses: '++id, sessionId, year, [sessionId+year]',
    });
    legacy.version(8).stores({
      creditInterests: '++id, sessionId, date',
      creditInterestResults: '++id, sessionId, date',
    });
    legacy.version(10).stores({
      trades:
        '++id, sessionId, symbol, datetime, [sessionId+symbol], [sessionId+symbol+isin]',
      dividends:
        '++id, sessionId, symbol, date, [sessionId+symbol], [sessionId+symbol+isin]',
    });
    legacy.version(13).stores({ sessions: 'id, year' });
    await legacy.open();
    await legacy.table('sessions').add({
      id: 's1',
      year: 2024,
      createdAt: new Date(),
      updatedAt: new Date(),
      files: [],
      status: 'calculated',
      calculatedAt: new Date('2025-04-01T00:00:00.000Z'),
    });
    await legacy.table('trades').bulkAdd([
      { sessionId: 's1', symbol: 'AAPL', isin: 'US0378331005', type: 'sell' },
      { sessionId: 's1', symbol: 'MSFT', type: 'sell' },
    ]);
    await legacy.table('carryInPositions').bulkAdd([
      { sessionId: 's1', symbol: 'AAPL', quantity: 25, year: 2023 },
      { sessionId: 's1', symbol: 'MSFT', quantity: 5, year: 2023 },
    ]);
    await legacy.table('tradeResults').add({
      sessionId: 's1',
      symbol: 'AAPL',
      datetime: new Date(),
      type: 'sell',
    });
    legacy.close();

    const klopit = new KlopitDB(dbName);
    await klopit.open();

    assert.equal(await klopit.trades.count(), 2);
    assert.equal(await klopit.carryInPositions.count(), 2);
    assert.equal(await klopit.tradeResults.count(), 0);

    const carryIns = await klopit.carryInPositions.orderBy('symbol').toArray();
    assert.equal(carryIns[0].isin, 'US0378331005');
    assert.equal(carryIns[0].costBasisSource, 'missing');
    assert.equal(carryIns[0].quantity, 25);
    assert.equal(carryIns[1].isin, undefined);

    const session = await klopit.sessions.get('s1');
    assert.ok(session);
    assert.equal(session.status, 'draft');
    assert.equal(session.calculatedAt, undefined);

    klopit.close();
  });
});

void describe('KlopitDB v15 upgrade (NBP null-rate purge)', () => {
  void it('drops cached null NBP rates, keeps real rates and flags calculated sessions stale', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

    const legacy = new Dexie(dbName);
    legacy.version(1).stores({
      sessions: 'id, year',
      trades: '++id, sessionId, symbol, datetime',
      dividends: '++id, sessionId, symbol, date',
      corporateActions: '++id, sessionId, datetime',
      tradeResults: '++id, sessionId, symbol, datetime',
      dividendResults: '++id, sessionId, symbol, date',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    });
    legacy.version(2).stores({
      withholdingTaxes: '++id, sessionId, symbol, date',
      carryInPositions: '++id, sessionId, symbol',
      transactionFees: '++id, sessionId, symbol, datetime',
    });
    legacy.version(3).stores({
      symbolCountryOverrides: '++id, sessionId, symbol',
    });
    legacy.version(6).stores({
      priorLosses: '++id, sessionId, year, [sessionId+year]',
    });
    legacy.version(8).stores({
      creditInterests: '++id, sessionId, date',
      creditInterestResults: '++id, sessionId, date',
    });
    legacy.version(13).stores({
      trades:
        '++id, sessionId, symbol, datetime, [sessionId+symbol], [sessionId+symbol+isin]',
      dividends:
        '++id, sessionId, symbol, date, [sessionId+symbol], [sessionId+symbol+isin]',
    });
    // Start at v14 so only the v15 upgrade runs (v14 clears derived tables).
    legacy.version(14).stores({});
    await legacy.open();
    const calculatedAt = new Date('2026-10-14T08:00:00.000Z');
    await legacy.table('sessions').add({
      id: 'calculated-session',
      year: 2026,
      createdAt: calculatedAt,
      updatedAt: calculatedAt,
      files: [],
      status: 'calculated',
      calculatedAt,
      showDividendsInPitZg: false,
    });
    await legacy.table('trades').add({
      sessionId: 'calculated-session',
      symbol: 'AAPL',
      datetime: new Date(2026, 9, 13),
    });
    await legacy.table('taxSummaries').put({
      sessionId: 'calculated-session',
      year: 2026,
    });
    await legacy.table('nbpRates').bulkPut([
      {
        id: 'USD:2026-10-13',
        currency: 'USD',
        date: '2026-10-13',
        rate: 4.0,
        table: '200/A/NBP/2026',
      },
      {
        id: 'USD:2026-10-14',
        currency: 'USD',
        date: '2026-10-14',
        rate: null,
        table: '',
      },
    ]);
    legacy.close();

    const klopit = new KlopitDB(dbName);
    await klopit.open();

    assert.equal(await klopit.nbpRates.get('USD:2026-10-14'), undefined);
    assert.equal((await klopit.nbpRates.get('USD:2026-10-13'))?.rate, 4.0);
    assert.equal(await klopit.trades.count(), 1);
    assert.equal(await klopit.taxSummaries.count(), 1);
    const session = await klopit.sessions.get('calculated-session');
    assert.equal(session?.status, 'calculated');
    assert.ok(
      session.dataUpdatedAt !== undefined &&
        session.dataUpdatedAt.getTime() > calculatedAt.getTime(),
      'calculated session should be flagged stale',
    );

    klopit.close();
  });
});

void describe('KlopitDB v17 upgrade (plan-13 stale bump)', () => {
  void it('keeps all rows and flags calculated sessions stale', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

    const legacy = new Dexie(dbName);
    legacy.version(1).stores({
      sessions: 'id, year',
      trades: '++id, sessionId, symbol, datetime',
      dividends: '++id, sessionId, symbol, date',
      corporateActions: '++id, sessionId, datetime',
      tradeResults: '++id, sessionId, symbol, datetime',
      dividendResults: '++id, sessionId, symbol, date',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    });
    legacy.version(2).stores({
      withholdingTaxes: '++id, sessionId, symbol, date',
      carryInPositions: '++id, sessionId, symbol',
      transactionFees: '++id, sessionId, symbol, datetime',
    });
    legacy.version(3).stores({
      symbolCountryOverrides: '++id, sessionId, symbol',
    });
    legacy.version(6).stores({
      priorLosses: '++id, sessionId, year, [sessionId+year]',
    });
    legacy.version(8).stores({
      creditInterests: '++id, sessionId, date',
      creditInterestResults: '++id, sessionId, date',
    });
    legacy.version(13).stores({
      trades:
        '++id, sessionId, symbol, datetime, [sessionId+symbol], [sessionId+symbol+isin]',
      dividends:
        '++id, sessionId, symbol, date, [sessionId+symbol], [sessionId+symbol+isin]',
    });
    // Start at v16 so only the v17 upgrade runs.
    legacy.version(14).stores({});
    legacy.version(15).stores({});
    legacy.version(16).stores({});
    await legacy.open();
    const calculatedAt = new Date('2026-10-14T08:00:00.000Z');
    await legacy.table('sessions').add({
      id: 'calculated-session',
      year: 2026,
      createdAt: calculatedAt,
      updatedAt: calculatedAt,
      files: [],
      status: 'calculated',
      calculatedAt,
      showDividendsInPitZg: false,
    });
    await legacy.table('trades').add({
      sessionId: 'calculated-session',
      symbol: 'AAPL',
      datetime: new Date(2026, 9, 13),
    });
    await legacy.table('taxSummaries').put({
      sessionId: 'calculated-session',
      year: 2026,
    });
    await legacy.table('nbpRates').bulkPut([
      {
        id: 'USD:2026-10-13',
        currency: 'USD',
        date: '2026-10-13',
        rate: 4.0,
        table: '200/A/NBP/2026',
      },
      {
        id: 'USD:2026-10-14',
        currency: 'USD',
        date: '2026-10-14',
        rate: null,
        table: '',
      },
    ]);
    legacy.close();

    const klopit = new KlopitDB(dbName);
    await klopit.open();

    assert.equal((await klopit.nbpRates.get('USD:2026-10-14'))?.rate, null);
    assert.equal((await klopit.nbpRates.get('USD:2026-10-13'))?.rate, 4.0);
    assert.equal(await klopit.trades.count(), 1);
    assert.equal(await klopit.taxSummaries.count(), 1);
    const session = await klopit.sessions.get('calculated-session');
    assert.equal(session?.status, 'calculated');
    assert.deepEqual(session.calculatedAt, calculatedAt);
    assert.ok(
      session.dataUpdatedAt !== undefined &&
        session.dataUpdatedAt.getTime() > calculatedAt.getTime(),
      'calculated session should be flagged stale',
    );

    klopit.close();
  });
});

void describe('KlopitDB v18 upgrade (calculation options, otherCosts)', () => {
  void it('creates a usable otherCosts table and keeps cached rates and results', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;

    const legacy = new Dexie(dbName);
    // Start at v17 so only the v18 upgrade runs.
    legacy.version(17).stores({
      sessions: 'id, year',
      taxSummaries: 'sessionId',
      nbpRates: 'id, currency, date',
    });
    await legacy.open();
    const calculatedAt = new Date('2026-10-20T08:00:00.000Z');
    await legacy.table('sessions').add({
      id: 's1',
      year: 2026,
      createdAt: calculatedAt,
      updatedAt: calculatedAt,
      files: [],
      status: 'calculated',
      calculatedAt,
    });
    await legacy.table('taxSummaries').put({ sessionId: 's1', year: 2026 });
    await legacy.table('nbpRates').put({
      id: 'USD:2026-10-13',
      currency: 'USD',
      date: '2026-10-13',
      rate: 4,
      table: '200/A/NBP/2026',
    });
    legacy.close();

    const klopit = new KlopitDB(dbName);
    await klopit.open();
    await klopit.otherCosts.add({
      sessionId: 's1',
      kind: 'account-fee',
      date: new Date(2026, 5, 1),
      currency: 'USD',
      amount: 10,
    });
    assert.equal(
      await klopit.otherCosts.where('sessionId').equals('s1').count(),
      1,
    );
    assert.equal(await klopit.taxSummaries.count(), 1);
    assert.equal((await klopit.nbpRates.get('USD:2026-10-13'))?.rate, 4);
    const session = await klopit.sessions.get('s1');
    assert.equal(session?.status, 'calculated');
    assert.deepEqual(session.calculatedAt, calculatedAt);
    assert.ok(
      session.dataUpdatedAt !== undefined &&
        session.dataUpdatedAt.getTime() > calculatedAt.getTime(),
      'calculated session should be flagged stale',
    );
    klopit.close();
  });
});

const openTab = async (name: string) => {
  const tab = new KlopitDB(name);
  let notices = 0;
  closeOnUpgrade({
    db: tab,
    notify: () => {
      notices += 1;
    },
  });
  await tab.open();
  return { tab, notices: () => notices };
};
const session = (id: string) => ({
  id,
  year: 2026,
  createdAt: new Date(),
  updatedAt: new Date(),
  files: [],
  status: 'draft' as const,
});

void describe('closeOnUpgrade (an old tab while a newer version upgrades)', () => {
  void it('closes for good, tells the user once and keeps saved data', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;
    const { tab, notices } = await openTab(dbName);
    await tab.sessions.add(session('saved'));

    const running = tab.transaction('rw', tab.sessions, async () => {
      await tab.sessions.add(session('running-1'));
      await tab.sessions.add(session('running-2'));
    });
    const newer = new Dexie(dbName);
    newer.version(tab.verno + 1).stores({ sessions: 'id, year' });
    await newer.open();
    await running;

    assert.equal(notices(), 1);
    // Dexie's default handler would reopen the upgraded database here.
    await assert.rejects(tab.sessions.add(session('late')), {
      name: 'DatabaseClosedError',
    });
    assert.deepEqual(await newer.table('sessions').toCollection().keys(), [
      'running-1',
      'running-2',
      'saved',
    ]);
    newer.close();
  });

  void it('leaves a deleted database to the default handler', async () => {
    const dbName = `klopit_upgrade_${String(Date.now())}_${Math.random().toString(36).slice(2)}`;
    const { tab, notices } = await openTab(dbName);
    await Dexie.delete(dbName);
    assert.equal(notices(), 0);
    assert.equal(await tab.sessions.count(), 0);
    tab.close();
  });
});
