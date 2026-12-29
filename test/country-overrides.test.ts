import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, it, mock } from 'node:test';

import { render } from 'svelte/server';

import type { GleifIssuer } from '../src/core/gleif.js';
import { ibkrDefinition } from '../src/core/parsers/ibkr/index.js';
import type { PaymentKind } from '../src/core/types.js';
import type { SymbolCountryOverrideRecord } from '../src/lib/db.js';
import { enableSvelteImports, renderWithData } from './helpers/svelte-ssr.js';

(globalThis as unknown as { $state: <T>(value: T) => T }).$state = (value) =>
  value;
enableSvelteImports();

const [
  { db },
  { acceptIssuerCountry, assessIssuer, findIssuerLookups },
  { createSession },
  { isSessionStale },
  { calculateSessionTaxes },
  { default: IssuerResult },
  { default: IssuerLookup },
  { default: CountryMappingTable },
] = await Promise.all([
  import('../src/lib/db.js'),
  import('../src/lib/services/country-overrides.js'),
  import('../src/lib/services/session.js'),
  import('../src/lib/utils/stale.js'),
  import('../src/lib/services/tax.js'),
  import('../src/routes/data/IssuerResult.svelte'),
  import('../src/routes/data/IssuerLookup.svelte'),
  import('../src/routes/data/CountryMappingTable.svelte'),
]);

const TSM = 'US8740391003';
const AAPL = 'US0378331005';

type LookupArgs = Parameters<typeof findIssuerLookups>[0];

const lookupsOf = (changes: Partial<LookupArgs>) =>
  Object.fromEntries(
    findIssuerLookups({
      trades: [{ symbol: 'TSM', isin: TSM }],
      dividends: [{ symbol: 'TSM', isin: TSM }],
      withholdingTaxes: [],
      overrides: [],
      ...changes,
    }),
  );

const issuerOf = (changes: Partial<GleifIssuer>): GleifIssuer => ({
  lei: '549300KB6NK5SBD14S87',
  name: 'Taiwan Semiconductor Manufacturing Company Limited',
  country: 'TW',
  headquartersCountry: 'TW',
  jurisdiction: 'TW',
  ...changes,
});
const inCountry = (country: string) =>
  issuerOf({ country, headquartersCountry: country, jurisdiction: country });

const adrRow = (adrCountry: string) => ({
  symbol: 'TSM',
  isin: TSM,
  adrCountry,
});

/** An IBKR statement with a TSM dividend and one withholding row per suffix. */
function tsmStatement(suffixes: string[]) {
  const parser = ibkrDefinition.createParser();
  const payment = 'TSM(US8740391003) Cash Dividend USD 0.5 per Share';
  for (const line of [
    'Statement,Data,Period,"January 1, 2024 - December 31, 2024"',
    'Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Listing Exch,Multiplier,Type,Code',
    'Financial Instrument Information,Data,Stocks,TSM,TSMC ADR,1,US8740391003,NYSE,1,ADR,',
    'Dividends,Header,Currency,Date,Description,Amount',
    `Dividends,Data,USD,2024-06-15,${payment} (Ordinary Dividend),5`,
    'Withholding Tax,Header,Currency,Date,Description,Amount,Code',
    ...suffixes.map(
      (suffix) => `Withholding Tax,Data,USD,2024-06-15,${payment}${suffix},-1,`,
    ),
  ]) {
    parser.feed({ line });
  }
  return parser.finish();
}

const tax = (taxCountry?: string, kind?: PaymentKind) => ({
  symbol: 'TSM',
  taxCountry,
  kind,
});

const lookupsAfter = (suffixes: string[]) => {
  const { trades, dividends, withholdingTaxes, warnings } =
    tsmStatement(suffixes);
  return {
    lookups: lookupsOf({ trades, dividends, withholdingTaxes }),
    warnings: warnings.map(({ code }) => code),
  };
};

const assess = (issuer: GleifIssuer) =>
  assessIssuer({ issuer, currentCountry: 'US' });

const accept = (sessionId: string, isin = TSM) =>
  acceptIssuerCountry({ sessionId, symbol: 'TSM', isin, country: 'TW' });

const grosz = (amount: number) => Math.round(amount * 100) / 100;

const resultOf = (issuer: GleifIssuer, rate: string | undefined = '10%') =>
  render(IssuerResult, {
    props: {
      issuer,
      currentCountry: 'US',
      rateFor: () => rate,
      onuse: () => undefined,
    },
  }).body;

void describe('findIssuerLookups', () => {
  void it('offers a US ISIN with an ordinary dividend', () => {
    assert.deepEqual(lookupsOf({}), { TSM });
    assert.deepEqual(lookupsOf({ trades: [] }), { TSM });
    // Rows without an ISIN say nothing against the one that is known.
    assert.deepEqual(lookupsOf({ dividends: [{ symbol: 'TSM' }] }), { TSM });
  });

  void it('reads a hand-typed ISIN in any case', () => {
    const isin = ` ${TSM.toLowerCase()} `;
    assert.deepEqual(lookupsOf({ dividends: [{ symbol: 'TSM', isin }] }), {
      TSM,
    });
  });

  void it('needs a valid ISIN that starts with US', () => {
    for (const isin of ['USN070592100', AAPL]) {
      const rows = [{ symbol: 'X', isin }];
      assert.deepEqual(lookupsOf({ trades: [], dividends: rows }), { X: isin });
    }
    for (const isin of ['US8740391004', 'IE00B4L5Y983', 'US', undefined]) {
      const rows = [{ symbol: 'X', isin }];
      assert.deepEqual(lookupsOf({ trades: [], dividends: rows }), {}, isin);
    }
  });

  void it('needs a dividend that is not a payment in lieu', () => {
    const pil = { symbol: 'TSM', isin: TSM, kind: 'payment-in-lieu' } as const;
    assert.deepEqual(lookupsOf({ dividends: [] }), {});
    assert.deepEqual(lookupsOf({ dividends: [pil] }), {});
    assert.deepEqual(
      lookupsOf({ dividends: [pil, { symbol: 'TSM', isin: TSM }] }),
      { TSM },
    );
  });

  void it('leaves out a symbol with an override', () => {
    assert.deepEqual(lookupsOf({ overrides: [{ symbol: 'TSM' }] }), {});
    assert.deepEqual(lookupsOf({ overrides: [{ symbol: 'AAPL' }] }), { TSM });
  });

  void it('leaves out a symbol whose statement names an ADR country', () => {
    assert.deepEqual(lookupsOf({ dividends: [adrRow('TW')] }), {});
    assert.deepEqual(lookupsOf({ dividends: [adrRow('US')] }), {});
    // Two statements disagree: `adr-country-conflict` must stay visible.
    assert.deepEqual(
      lookupsOf({ dividends: [adrRow('TW'), adrRow('JP')] }),
      {},
    );
  });

  void it('leaves out a symbol whose withholding rows name several countries', () => {
    const conflict = [tax('TW'), tax(), tax('US', 'dividend')];
    assert.deepEqual(lookupsOf({ withholdingTaxes: conflict }), {});
    assert.deepEqual(
      lookupsOf({ withholdingTaxes: conflict.toReversed() }),
      {},
    );

    // One country, a payment in lieu, another symbol: no conflict.
    const lieu = tax('US', 'payment-in-lieu');
    const other = { symbol: 'AAPL', taxCountry: 'US' };
    for (const withholdingTaxes of [
      [tax('TW'), tax('TW'), tax()],
      [tax('TW'), lieu],
      [tax('TW'), other],
    ]) {
      assert.deepEqual(lookupsOf({ withholdingTaxes }), { TSM });
    }
  });

  void it('leaves out a symbol when one IBKR statement names two countries', () => {
    assert.deepEqual(lookupsAfter([' - TW Tax', ' - US Tax']), {
      lookups: {},
      warnings: ['adr-country-conflict'],
    });
    // Without a suffix the statement says nothing about the country.
    assert.deepEqual(lookupsAfter(['', '']), {
      lookups: { TSM },
      warnings: ['adr-country-assumed'],
    });
  });

  void it('leaves out a symbol with several ISINs', () => {
    // Different countries: `country-conflict` must stay visible.
    const foreign = [{ symbol: 'TSM', isin: 'IE00B4L5Y983' }];
    assert.deepEqual(lookupsOf({ trades: foreign }), {});
    // Two US instruments that share a ticker.
    const other = [{ symbol: 'TSM', isin: AAPL }];
    assert.deepEqual(lookupsOf({ trades: other }), {});
  });
});

void describe('assessIssuer', () => {
  void it('suggests the country when seat, office and law agree (TSM)', () => {
    assert.equal(assess(inCountry('TW')), 'suggest');
    assert.equal(assess(issuerOf({ jurisdiction: 'TW-TPE' })), 'suggest');
  });

  void it('confirms the current country (AAPL)', () => {
    const apple = { ...inCountry('US'), jurisdiction: 'US-CA' };
    assert.equal(assess(apple), 'matches');
  });

  void it('does not choose between two countries (BABA)', () => {
    const baba = { ...inCountry('KY'), headquartersCountry: 'HK' };
    assert.equal(assess(baba), 'head-office-differs');
    assert.equal(
      assess(issuerOf({ jurisdiction: 'TWX' })),
      'jurisdiction-differs',
    );
    assert.equal(
      assess(issuerOf({ jurisdiction: 'KY' })),
      'jurisdiction-differs',
    );
  });

  void it('does not suggest a country without a treaty rate (ZTO, CNOOC)', () => {
    assert.equal(assess(inCountry('KY')), 'no-treaty-rate');
    assert.equal(assess(inCountry('HK')), 'no-treaty-rate');
  });
});

/** A 2024 session: TSM dividend of PLN 1,000 with 21% withheld, and a sale. */
async function seedTsm(): Promise<string> {
  const { id: sessionId } = await createSession({ year: 2024 });
  const row = { sessionId, symbol: 'TSM', isin: TSM, currency: 'PLN' };
  const date = new Date(2024, 2, 15);
  await db.dividends.add({ ...row, date, amount: 1000, withholdingTax: 0 });
  await db.withholdingTaxes.add({ ...row, date, amount: -210 });
  await db.trades.bulkAdd([
    {
      ...row,
      datetime: new Date(2024, 0, 10),
      type: 'buy',
      quantity: 1,
      price: 100,
      proceeds: -100,
      commission: 0,
      commissionCurrency: 'PLN',
    },
    {
      ...row,
      datetime: new Date(2024, 5, 10),
      type: 'sell',
      quantity: 1,
      price: 300,
      proceeds: 300,
      commission: 0,
      commissionCurrency: 'PLN',
    },
  ]);
  return sessionId;
}

const overridesOf = async (sessionId: string) =>
  (
    await db.symbolCountryOverrides
      .where('sessionId')
      .equals(sessionId)
      .toArray()
  ).map(({ symbol, country, scope }) => ({ symbol, country, scope }));

void describe('acceptIssuerCountry', () => {
  afterEach(async () => {
    mock.restoreAll();
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  void it('lowers the TSM credit from 150 to 100 and keeps the gains country', async () => {
    const sessionId = await seedTsm();
    const calculate = async () => {
      const result = await calculateSessionTaxes({ sessionId });
      const [dividend] = result.dividends;
      return {
        credit: grosz(dividend.deductibleWithholdingPln),
        due: grosz(dividend.taxToPayPln),
        dividends: dividend.country,
        gains: result.trades.find((t) => t.type === 'sell')?.country,
      };
    };
    const us = { credit: 150, due: 40, dividends: 'US', gains: 'US' };
    assert.deepEqual(await calculate(), us);

    assert.equal(await accept(sessionId), true);
    assert.deepEqual(await overridesOf(sessionId), [
      { symbol: 'TSM', country: 'TW', scope: 'dividends' },
    ]);
    // The stale mark is written just after the transaction.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const session = await db.sessions.get(sessionId);
    assert.ok(session);
    const { calculatedAt, dataUpdatedAt } = session;
    assert.ok(isSessionStale({ calculatedAt, dataUpdatedAt }));

    const tw = { credit: 100, due: 90, dividends: 'TW', gains: 'US' };
    assert.deepEqual(await calculate(), tw);
  });

  void it('keeps an existing override of any scope', async () => {
    const base = { symbol: 'TSM', country: 'JP' };
    // Overrides from before scopes existed have none; it means 'both'.
    const overrides: Omit<SymbolCountryOverrideRecord, 'id' | 'sessionId'>[] = [
      { ...base, scope: 'gains' },
      { ...base, scope: 'dividends' },
      { ...base, scope: 'both' },
      base,
    ];
    await Promise.all(
      overrides.map(async (existing) => {
        const sessionId = await seedTsm();
        await db.symbolCountryOverrides.add({ sessionId, ...existing });
        assert.equal(await accept(sessionId), false);
        assert.deepEqual(await overridesOf(sessionId), [
          { scope: undefined, ...existing },
        ]);
      }),
    );
  });

  void it('refuses when the rows changed after the lookup', async () => {
    const row = {
      symbol: 'TSM',
      currency: 'PLN',
      date: new Date(2024, 3, 1),
      amount: 1,
      withholdingTax: 0,
    };
    const changes = [
      { isin: AAPL },
      { isin: 'IE00B4L5Y983' },
      { isin: TSM, adrCountry: 'JP' },
    ];
    await Promise.all(
      changes.map(async (change) => {
        const sessionId = await seedTsm();
        await db.dividends.add({ sessionId, ...row, ...change });
        assert.equal(await accept(sessionId), false);
        assert.deepEqual(await overridesOf(sessionId), []);
      }),
    );
    // The symbol got another ISIN: the result belongs to the old one.
    assert.equal(await accept(await seedTsm(), AAPL), false);
  });

  void it('refuses when the withholding rows name several countries', async () => {
    const sessionId = await seedTsm();
    const row = {
      symbol: 'TSM',
      isin: TSM,
      currency: 'PLN',
      date: new Date(2024, 5, 15),
      amount: -1,
    };
    await db.withholdingTaxes.bulkAdd([
      { ...row, sessionId, taxCountry: 'TW' },
      { ...row, sessionId, taxCountry: 'US' },
    ]);
    assert.equal(await accept(sessionId), false);
    assert.deepEqual(await overridesOf(sessionId), []);

    // Rows of another symbol or session do not count.
    const free = await seedTsm();
    await db.withholdingTaxes.bulkAdd([
      { ...row, sessionId: free, taxCountry: 'TW' },
      { ...row, sessionId: free, taxCountry: 'US', symbol: 'AAPL' },
    ]);
    assert.equal(await accept(free), true);
  });

  void it('does not look at other sessions', async () => {
    const other = await seedTsm();
    await accept(other);
    const sessionId = await seedTsm();
    assert.equal(await accept(sessionId), true);
  });
});

const tableOf = (sessionId: string, unanswered?: number) =>
  renderWithData(
    CountryMappingTable,
    { sessionId, sessionYear: 2024, dividendCreditCap: 'treaty' },
    unanswered,
  );
const CHECK_BUTTON = /<button[^>]*aria-label="Check issuer of TSM at GLEIF"/;
const INTRO = /Nothing is sent until you click\./;

void describe('country mapping table', () => {
  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  void it('says what a check sends wherever it offers one', async () => {
    const { body } = await tableOf(await seedTsm());
    assert.match(body, CHECK_BUTTON);
    assert.match(body, INTRO);
  });

  void it('offers no check when the rows forbid it, even while they load', async () => {
    const withOverride = await seedTsm();
    await db.symbolCountryOverrides.add({
      sessionId: withOverride,
      symbol: 'TSM',
      country: 'JP',
      scope: 'gains',
    });
    const withConflict = await seedTsm();
    await db.withholdingTaxes.bulkAdd(
      ['TW', 'US'].map((taxCountry) => ({
        sessionId: withConflict,
        symbol: 'TSM',
        currency: 'PLN',
        date: new Date(2024, 5, 15),
        amount: -1,
        taxCountry,
      })),
    );
    for (const sessionId of [withOverride, withConflict]) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- renders share the answers of the queries
      const { body, queryCount } = await tableOf(sessionId);
      assert.match(body, /TSM/);
      assert.doesNotMatch(body, CHECK_BUTTON);
      assert.doesNotMatch(body, INTRO);
      for (let index = 0; index < queryCount; index++) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- as above
        const partial = await tableOf(sessionId, index);
        assert.doesNotMatch(partial.body, CHECK_BUTTON, `query ${index}`);
      }
    }
  });
});

void describe('issuer components', () => {
  void it('escapes the text that GLEIF sends', () => {
    const markup = '<img src=x onerror=alert(1)>';
    const html = resultOf(issuerOf({ name: markup, jurisdiction: markup }));
    assert.ok(!html.includes('<img'));
    assert.equal(html.split('&lt;img src=x onerror=alert(1)').length, 3);
  });

  void it('has a button only for a suggestion', () => {
    assert.match(
      resultOf(inCountry('TW')),
      /<button[\s\S]*Use TW for dividends \(credit cap 10%\)/,
    );
    for (const country of ['US', 'KY', 'HK']) {
      assert.doesNotMatch(resultOf(inCountry(country)), /<button/, country);
    }
    const baba = resultOf({ ...inCountry('KY'), headquartersCountry: 'HK' });
    assert.doesNotMatch(baba, /<button/);
    assert.match(baba, /Head office: HK/);
  });

  void it('leaves out the cap when it does not depend on the country', () => {
    const html = render(IssuerResult, {
      props: {
        issuer: inCountry('TW'),
        currentCountry: 'US',
        rateFor: () => undefined,
        onuse: () => undefined,
      },
    }).body;
    assert.match(html, /Use TW for dividends\s*</);
  });

  void it('sends nothing when it is rendered', () => {
    const request = mock.method(globalThis, 'fetch', () => {
      throw new Error('no request without a click');
    });
    const { body } = render(IssuerLookup, {
      props: {
        sessionId: 's',
        symbol: 'TSM',
        isin: TSM,
        currentCountry: 'US',
        rateFor: () => '10%',
        describedby: 'intro',
        oncheck: () => undefined,
        onaccept: () => undefined,
      },
    });
    assert.match(body, /aria-label="Check issuer of TSM at GLEIF"/);
    assert.equal(request.mock.callCount(), 0);
    mock.restoreAll();
  });

  void it('contacts GLEIF from one click handler only', () => {
    const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(ts|svelte)$/.test(file))
      .filter((file) => !file.startsWith('lib/paraglide'))
      .map((file) => ({ file, text: readFileSync(`src/${file}`, 'utf8') }));
    const users = sources
      .filter(({ text }) => /fetchIssuerByIsin|api\.gleif\.org/.test(text))
      .map(({ file }) => file)
      .toSorted();
    assert.deepEqual(users, [
      'core/gleif.ts',
      'routes/data/IssuerLookup.svelte',
    ]);

    const lookup = readFileSync('src/routes/data/IssuerLookup.svelte', 'utf8');
    assert.equal(lookup.split('fetchIssuerByIsin(').length, 2);
    assert.equal(lookup.split('onclick={check}').length, 2);
    assert.equal(lookup.match(/\bcheck\b(?=[(}])/g)?.length, 2);
    assert.doesNotMatch(lookup, /\$effect|onMount|\{@html/);
    const result = readFileSync('src/routes/data/IssuerResult.svelte', 'utf8');
    assert.doesNotMatch(result, /\{@html [a-z]/);
  });
});
