import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { after, describe, it } from 'node:test';

import {
  sectionGForeignFlatTax,
  sumDeductibleWithholding,
  sumDividendIncome,
} from '../src/core/tax/aggregates.js';
import { calculateDividends } from '../src/core/tax/dividends.js';
import {
  getDividendCreditCapRate,
  TREATY_DIVIDEND_RATE_MAP,
} from '../src/core/tax/treaty-rates.js';
import type { DividendCreditCap } from '../src/core/types.js';
import { load } from '../src/routes/docs/dividends/treaty-rates/+page.js';

import { getLocale, overwriteGetLocale } from '#lib/paraglide/runtime.js';

const root = resolve(import.meta.dirname, '..');
const LOCALES = ['en', 'pl', 'uk'] as const;

const originalGetLocale = getLocale;
after(() => {
  overwriteGetLocale(originalGetLocale);
});

function pageData(locale: (typeof LOCALES)[number]) {
  overwriteGetLocale(() => locale);
  return load();
}

/** 1,000 PLN from the US with 300 PLN withheld. */
function example(dividendCreditCap: DividendCreditCap) {
  const row = {
    symbol: 'AAPL',
    currency: 'USD',
    date: new Date(2026, 2, 2),
    exchangeRate: 1,
    rateUnavailable: false,
  };
  const rows = calculateDividends({
    dividends: [{ ...row, amount: 1000 }],
    withholdingTaxes: [{ ...row, amount: -300 }],
    taxPeriod: {
      year: 2026,
      from: new Date(2026, 0, 1),
      to: new Date(2026, 11, 31),
    },
    symbolCountryMap: new Map([['AAPL', 'US']]),
    dividendCreditCap,
  });
  const income = sumDividendIncome({ rows });
  const credit = sumDeductibleWithholding({ rows });
  const sectionG = sectionGForeignFlatTax({
    dividendIncomePln: income,
    dividendDeductiblePln: credit,
    interestIncomePln: 0,
    interestForeignTaxPln: 0,
  });
  const withheld = rows[0].withholdingTaxPln;
  return [
    income,
    withheld,
    sectionG.poz47,
    sectionG.poz48,
    sectionG.poz49,
    withheld - credit,
  ];
}

void describe('treaty rates guide', () => {
  void it('the example gives 150 credited and 40 due, or 190 and 0', () => {
    assert.deepEqual(example('treaty'), [1000, 300, 190, 150, 40, 150]);
    assert.deepEqual(example('domestic19'), [1000, 300, 190, 190, 0, 110]);
  });

  for (const locale of LOCALES) {
    void it(`${locale}: the example table shows the calculated amounts`, () => {
      const { rows } = pageData(locale).content.exampleTable;
      const column = (index: number) =>
        rows.map((row) => Number(row[index].replaceAll(/\D/g, '')));
      assert.deepEqual(column(1), example('treaty'));
      assert.deepEqual(column(2), example('domestic19'));
    });

    void it(`${locale}: the table has every mapped rate, with its first year`, () => {
      const { rows } = pageData(locale).content.ratesTable;
      assert.deepEqual(
        rows.map((row) => row.code).toSorted(),
        [...TREATY_DIVIDEND_RATE_MAP.keys()].toSorted(),
      );
      for (const { code, name, limit } of rows) {
        const entry = TREATY_DIVIDEND_RATE_MAP.get(code);
        assert.ok(entry);
        assert.notEqual(name, code);
        assert.ok(limit.startsWith(`${(entry.rate * 100).toFixed(0)}%`), code);
        if (entry.fromYear === undefined) {
          assert.match(limit, /^\d+%$/, code);
        } else {
          assert.ok(limit.includes(String(entry.fromYear)), code);
          // The rate before is the one the calculation and the issuer check use.
          const before = getDividendCreditCapRate({
            country: code,
            year: entry.fromYear - 1,
          });
          assert.ok(
            limit.includes(` ${(before * 100).toFixed(0)}%`),
            `${code}: ${limit}`,
          );
        }
      }
    });

    void it(`${locale}: the table names the earlier limits of BR, GE and MY`, () => {
      const { rows } = pageData(locale).content.ratesTable;
      for (const [code, rates] of [
        ['BR', ['15%', '19%']],
        ['GE', ['5%', '10%']],
        ['MY', ['5%', '0%']],
      ] as const) {
        const limit = rows.find((row) => row.code === code)?.limit ?? '';
        assert.deepEqual(limit.match(/\d+%/g), rates, limit);
      }
    });

    void it(`${locale}: every rate was checked against the treaty text`, () => {
      const { ratesTable, sections } = pageData(locale).content;
      const [checked] = ratesTable.rows.map((row) => row.checked);
      assert.match(checked, /^(Treaty text|Tekst umowy|Текст договору)$/);
      assert.ok(ratesTable.rows.every((row) => row.checked === checked));
      assert.doesNotMatch(JSON.stringify([ratesTable, sections]), /PwC/);
    });

    void it(`${locale}: the item on Russia and Belarus names the rates used`, () => {
      const data = pageData(locale);
      const index = data.content.sections.rates.items?.findIndex((item) =>
        /Belarus|Białoruś|Білорусь/.test(item),
      );
      assert.ok(index !== undefined && index >= 0);
      const item = data.content.sections.rates.items?.[index] ?? '';
      const rates = ['RU', 'BY'].map(
        (country) =>
          `${(getDividendCreditCapRate({ country, year: 2026 }) * 100).toFixed(0)}%`,
      );
      assert.deepEqual(item.match(/\d+%/g), rates);
      const { items } = data.sections.find(({ id }) => id === 'rates') ?? {};
      assert.deepEqual(items?.[index], ['kis107-2025', 'kis709525']);
    });

    void it(`${locale}: title, description and answer have the agreed length`, () => {
      const { content, meta } = pageData(locale);
      assert.ok(meta.title.length <= 60, meta.title);
      assert.ok(meta.description.length <= 158, meta.description);
      const words = content.intro.split(/\s+/).length;
      assert.ok(words >= 40 && words <= 60, `${String(words)} words`);
    });

    void it(`${locale}: same sections, paragraphs and items as in English`, () => {
      const shape = (data: ReturnType<typeof pageData>) => ({
        sections: data.sections.map(({ id, body, items }) => {
          const section = data.content.sections[id];
          // Every paragraph and item has its own (possibly empty) source list.
          assert.equal(section.body.length, body.length, id);
          assert.equal(section.items?.length, items?.length, id);
          return [id, section.body.length, section.items?.length];
        }),
        faq: data.content.faqPairs.length,
        example: data.content.exampleTable.rows.length,
        links: data.content.relatedLinks.map((link) => link.href),
      });
      assert.deepEqual(shape(pageData(locale)), shape(pageData('en')));
    });

    void it(`${locale}: the built page shows every limit in its row`, (t) => {
      const prefix = locale === 'en' ? '' : `${locale}/`;
      const file = resolve(
        root,
        `build/${prefix}docs/dividends/treaty-rates/index.html`,
      );
      if (!existsSync(file)) {
        t.skip('page not built — run `pnpm build` first');
        return;
      }
      const built = new Map(
        [...readFileSync(file, 'utf8').matchAll(/<tr[\s\S]*?<\/tr>/g)].map(
          ([row]) => [/\(([A-Z]{2})\)/.exec(row)?.[1], row],
        ),
      );
      for (const { code, limit } of pageData(locale).content.ratesTable.rows) {
        assert.ok(built.get(code)?.includes(limit), code);
      }
    });
  }
});
