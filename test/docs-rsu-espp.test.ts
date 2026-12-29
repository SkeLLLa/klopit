import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import { calculateTaxes } from '../src/core/tax/calculator.js';
import { buildPit38 } from '../src/core/tax/pit38.js';
import type { EnrichedTrade, TradeIncentive } from '../src/core/types.js';
import {
  getLocale,
  overwriteGetLocale,
  type Locale,
} from '../src/lib/paraglide/runtime.js';
import { load } from '../src/routes/docs/rsu-espp/+page.js';

const LOCALES: Locale[] = ['en', 'pl', 'uk'];
const YEAR = 2026;

const originalGetLocale = getLocale;
after(() => {
  overwriteGetLocale(originalGetLocale);
});

function page(locale: Locale) {
  overwriteGetLocale(() => locale);
  return load();
}

function makeTrade(overrides: Partial<EnrichedTrade>): EnrichedTrade {
  return {
    symbol: 'ACME',
    currency: 'USD',
    datetime: new Date(YEAR, 0, 15),
    quantity: 10,
    price: 0,
    proceeds: 0,
    commission: 0,
    commissionCurrency: 'USD',
    type: 'buy',
    exchangeRate: 4,
    commissionExchangeRate: 4,
    rateUnavailable: false,
    ...overrides,
  };
}

/** The guide's example: 10 shares worth USD 100 at 4.00, sold at 4.10. */
function example(args: {
  source: 'rsu' | 'espp';
  regime?: TradeIncentive['regime'];
  sellPrice?: number;
}) {
  const sellPrice = args.sellPrice ?? 120;
  const { trades, summary } = calculateTaxes({
    trades: [
      makeTrade({
        source: args.source,
        price: args.source === 'rsu' ? 0 : 85,
        incentive: { regime: args.regime, fmvPerShare: 100 },
      }),
      makeTrade({
        type: 'sell',
        datetime: new Date(YEAR, 5, 1),
        price: sellPrice,
        proceeds: 10 * sellPrice,
        exchangeRate: 4.1,
        commissionExchangeRate: 4.1,
      }),
    ],
    dividends: [],
    creditInterests: [],
    withholdingTaxes: [],
    corporateActions: [],
    carryInPositions: [],
    taxPeriod: {
      year: YEAR,
      from: new Date(YEAR, 0, 1),
      to: new Date(YEAR, 11, 31),
    },
  });
  const form = buildPit38({
    trades: trades.filter((trade) => trade.type === 'sell'),
    dividends: [],
    summary,
  });
  return {
    proceeds: form[22],
    cost: form[23],
    gain: form[28],
    loss: form[29],
    tax: form[35],
    missingCost: summary.missingCostCount,
  };
}

/** What must not differ between the languages. */
function shape(locale: Locale) {
  const { content } = page(locale);
  return {
    faq: content.faqPairs.length,
    tables: Object.values(content.sections).map((section) =>
      section.table?.rows.map((row) => row.length),
    ),
    links: content.relatedLinks.map((link) => link.href),
  };
}

const digits = (cell: string): number => Number(cell.replaceAll(/\D/g, ''));

void describe('RSU / ESPP guide', () => {
  void it('the example matches the engine', () => {
    assert.deepEqual(
      example({ source: 'rsu', regime: 'taxed-at-acquisition' }),
      {
        proceeds: 4920,
        cost: 4000,
        gain: 920,
        loss: 0,
        tax: 175,
        missingCost: 0,
      },
    );
    assert.deepEqual(example({ source: 'rsu', regime: 'qualifying' }), {
      proceeds: 4920,
      cost: 0,
      gain: 4920,
      loss: 0,
      tax: 935,
      missingCost: 0,
    });
  });

  void it('sold below the taxed value gives the loss from the FAQ', () => {
    const result = example({
      source: 'rsu',
      regime: 'taxed-at-acquisition',
      sellPrice: 90,
    });
    assert.equal(result.proceeds, 3690);
    assert.equal(result.loss, 310);
    for (const locale of LOCALES) {
      const answer = page(locale).content.faqPairs[2].a.replaceAll(',', '');
      assert.match(answer, /3690/);
      assert.match(answer, /310/);
    }
  });

  void it('without a regime the cost is the price paid and flagged missing', () => {
    const result = example({ source: 'espp' });
    assert.equal(result.cost, 3400);
    assert.equal(result.missingCost, 1);
  });

  for (const locale of LOCALES) {
    void it(`${locale}: the example table shows the engine's numbers`, () => {
      const rows = page(locale).content.sections.example.table?.rows ?? [];
      const expected = (['rsu', 'espp'] as const).flatMap((source) =>
        (['taxed-at-acquisition', 'qualifying'] as const).map((regime) => {
          const { cost, gain, tax } = example({ source, regime });
          return [source.toUpperCase(), cost, gain, tax];
        }),
      );
      assert.deepEqual(
        rows.map(([label, ...cells]) => [
          label.split(',')[0],
          ...cells.map((cell) => digits(cell)),
        ]),
        expected,
      );
    });

    void it(`${locale}: title, description and answer have the right length`, () => {
      const { content, meta } = page(locale);
      assert.ok(meta.title.length <= 60, meta.title);
      assert.ok(
        meta.description.length <= 158,
        `description: ${String(meta.description.length)} characters`,
      );
      const words = content.intro
        .split(/\s+/)
        .filter((word) => /[\p{L}\d]/u.test(word)).length;
      assert.ok(words >= 40 && words <= 60, `intro: ${String(words)} words`);
    });

    void it(`${locale}: every section has the paragraphs and sources of the page`, () => {
      const { content, sections, sources } = page(locale);
      const known = new Set(sources.map((source) => source.key));
      assert.deepEqual(
        Object.keys(content.sections),
        sections.map((section) => section.id),
      );
      for (const { id, body, items } of sections) {
        const section = content.sections[id];
        assert.equal(section.body.length, body.length, id);
        assert.equal(section.items?.length, items?.length, id);
        assert.ok(section.title.endsWith('?'), section.title);
        for (const key of [...body, ...(items ?? [])].flat()) {
          assert.ok(known.has(key), `${id}: ${key}`);
        }
      }
    });
  }

  void it('all languages have the same questions, tables and links', () => {
    assert.deepEqual(shape('pl'), shape('en'));
    assert.deepEqual(shape('uk'), shape('en'));
  });
});
