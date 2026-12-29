import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  calculateCapitalGains,
  type CarryInWarning,
} from '../src/core/tax/capital-gains.js';
import type {
  EnrichedCorporateAction,
  EnrichedTrade,
} from '../src/core/types.js';
import { locales, overwriteGetLocale } from '../src/lib/paraglide/runtime.js';
import { load } from '../src/routes/docs/fifo-accounts/+page.js';

const A = 'ibkr:A';
const B = 'schwab:B';

function trade(args: {
  type: 'buy' | 'sell';
  account: string;
  price: number;
  month: number;
}): EnrichedTrade {
  return {
    symbol: 'XYZ',
    isin: 'US0000000001',
    currency: 'PLN',
    datetime: new Date(2026, args.month, 10),
    quantity: 10,
    price: args.price,
    proceeds: args.type === 'sell' ? 10 * args.price : 0,
    commission: 0,
    commissionCurrency: 'PLN',
    type: args.type,
    account: args.account,
    exchangeRate: 1,
    commissionExchangeRate: 1,
    rateUnavailable: false,
  };
}

const transferAToB: EnrichedCorporateAction = {
  type: 'transfer',
  symbol: 'XYZ',
  isin: 'US0000000001',
  datetime: new Date(2026, 2, 10),
  fromAccount: A,
  toAccount: B,
  quantity: 10,
  numerator: 1,
  denominator: 1,
  cashExchangeRate: 1,
  cashRateUnavailable: false,
};

/** The guide's example: [proceeds, cost, gain] of each sale from account B. */
function example(
  args: {
    accountOfFirstBuy?: string;
    transfer?: boolean;
    sellRest?: boolean;
  } = {},
): number[][] {
  const warnings: CarryInWarning[] = [];
  const results = calculateCapitalGains({
    trades: [
      trade({
        type: 'buy',
        account: args.accountOfFirstBuy ?? A,
        price: 100,
        month: 0,
      }),
      trade({ type: 'buy', account: B, price: 200, month: 1 }),
      trade({ type: 'sell', account: B, price: 250, month: 3 }),
      ...(args.sellRest
        ? [trade({ type: 'sell', account: B, price: 250, month: 4 })]
        : []),
    ],
    corporateActions: args.transfer ? [transferAToB] : [],
    carryInPositions: [],
    taxPeriod: {
      year: 2026,
      from: new Date(2026, 0, 1),
      to: new Date(2026, 11, 31),
    },
    onWarning: (warning) => warnings.push(warning),
  });
  assert.deepEqual(warnings, []);
  return results
    .filter((result) => result.type === 'sell')
    .map((result) => [result.proceedsPln, result.costPln, result.gainLossPln]);
}

const pages = locales.map((locale) => {
  overwriteGetLocale(() => locale);
  return { locale, ...load() };
});

const numbers = (row: string[]) =>
  row.slice(1).map((cell) => Number(cell.replaceAll(',', '')));

void describe('FIFO accounts guide', () => {
  void it('shows what the engine calculates for the example', () => {
    // Art. 24 ust. 10: one queue per account.
    const [separate] = example();
    const [pooled] = example({ accountOfFirstBuy: B });
    const [moved] = example({ transfer: true });
    assert.deepEqual(separate, [2500, 2000, 500]);
    assert.deepEqual(pooled, [2500, 1000, 1500]);
    assert.deepEqual(moved, [2500, 1000, 1500]);

    for (const { locale, content } of pages) {
      assert.deepEqual(
        content.tables.accounts.rows.map(numbers),
        [separate, pooled],
        locale,
      );
      assert.deepEqual(
        content.tables.transfer.rows.map(numbers),
        [separate, moved],
        locale,
      );
    }
  });

  void it('a transfer changes the order of gains, not their total', () => {
    const gains = example({ transfer: true, sellRest: true }).map(
      ([, , gain]) => gain,
    );
    assert.deepEqual(gains, [1500, 500]);
  });

  void it('has the same sections, items and links in every language', () => {
    const [first] = pages;
    for (const { locale, content, sections } of pages) {
      for (const { id, body, items } of sections) {
        const section = content.sections[id];
        assert.equal(section.body.length, body.length, `${locale} ${id}`);
        assert.equal(section.items?.length, items?.length, `${locale} ${id}`);
      }
      assert.deepEqual(
        Object.keys(content.sections),
        sections.map(({ id }) => id),
        locale,
      );
      assert.equal(content.faqPairs.length, 3, locale);
      assert.deepEqual(
        content.related.map(({ href }) => href),
        first.content.related.map(({ href }) => href),
        locale,
      );
    }
  });

  void it('cites only sources it lists', () => {
    const [{ sources, sections }] = pages;
    const listed = new Set(sources.map(({ key }) => key));
    const cited = sections.flatMap(({ body, items }) => [
      ...body.flat(),
      ...(items ?? []).flat(),
    ]);
    assert.deepEqual(
      cited.filter((key) => !listed.has(key)),
      [],
    );
    assert.equal(sources.length, 5);
  });

  void it('fits the title, description and opening answer limits', () => {
    for (const { locale, content, meta } of pages) {
      assert.ok(meta.title.length <= 60, `${locale} title`);
      assert.ok(meta.description.length <= 158, `${locale} description`);
      const words = content.intro.split(/\s+/).length;
      assert.ok(words >= 40 && words <= 60, `${locale} intro: ${words} words`);
    }
  });
});
