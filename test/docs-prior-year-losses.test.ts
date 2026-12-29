import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import {
  capitalGainsTax,
  roundedCapitalGainsBase,
} from '../src/core/tax/aggregates.js';
import {
  applyLossCarryForward,
  LOSS_CARRY_FORWARD_YEARS,
  ONE_OFF_FIRST_LOSS_YEAR,
} from '../src/core/tax/loss-carry-forward.js';
import type { PriorYearLoss } from '../src/core/types.js';
import { pit38Position } from '../src/lib/utils/pit38-edition.js';
import { load } from '../src/routes/docs/prior-year-losses/+page.js';

import { getLocale, overwriteGetLocale } from '#lib/paraglide/runtime.js';

const LOCALES = ['en', 'pl', 'uk'] as const;

const originalGetLocale = getLocale;
after(() => {
  overwriteGetLocale(originalGetLocale);
});

const pages = LOCALES.map((locale) => {
  overwriteGetLocale(() => locale);
  return { locale, ...load() };
});

/** Digits of an amount, whatever the locale's grouping and currency. */
const amount = (text: string): number => Number(text.replaceAll(/\D/g, ''));

/** The number as each page groups it. */
const grouped = (locale: string, value: number): string =>
  value.toLocaleString('en-US').replaceAll(',', locale === 'en' ? ',' : ' ');

function deduct(args: {
  gainPln: number;
  loss: Partial<PriorYearLoss>;
  year?: number;
}) {
  return applyLossCarryForward({
    gainPln: args.gainPln,
    currentYear: args.year ?? 2026,
    priorLosses: [
      { year: 2025, totalLossPln: 0, alreadyDeductedPln: 0, ...args.loss },
    ],
  });
}

/** Deduction by the 50% method and by the one-off method. */
const byMethod = (totalLossPln: number, gainPln: number) =>
  (['half', 'one-off'] as const).map(
    (method) => deduct({ gainPln, loss: { totalLossPln, method } }).deductedPln,
  );

const shape = ({ content, sections }: (typeof pages)[number]) => ({
  sections: sections.map(({ id }) => ({
    id,
    body: content.sections[id].body.length,
    items: content.sections[id].items?.length ?? 0,
  })),
  tables: Object.entries(content.tables).map(([id, { headers, rows }]) => [
    id,
    headers.length,
    rows.map((row) => row.length),
  ]),
  faq: content.faqPairs.length,
  related: content.related.map(({ path }) => path),
});

void describe('prior-year losses guide: examples match the engine', () => {
  void it('100,000 loss and 100,000 income, by both methods', () => {
    const columns = (['half', 'one-off'] as const).map((method) => {
      const { deductedPln } = deduct({
        gainPln: 100_000,
        loss: { totalLossPln: 100_000, method },
      });
      const base = roundedCapitalGainsBase({
        gainPostLcfPln: 100_000 - deductedPln,
      });
      const tax = capitalGainsTax({ base });
      return [100_000, deductedPln, base, tax, 100_000 - deductedPln];
    });
    assert.deepEqual(columns, [
      [100_000, 50_000, 50_000, 9_500, 50_000],
      [100_000, 100_000, 0, 0, 0],
    ]);
    for (const { locale, content } of pages) {
      const { rows } = content.tables.example;
      assert.deepEqual(
        [1, 2].map((column) => rows.map((row) => amount(row[column]))),
        columns,
        locale,
      );
    }
  });

  void it('8,000,000 loss: 5,000,000 at once, then the other 3,000,000', () => {
    const first = deduct({
      gainPln: 10_000_000,
      loss: { totalLossPln: 8_000_000, method: 'one-off' },
    });
    const second = applyLossCarryForward({
      gainPln: 10_000_000,
      currentYear: 2027,
      priorLosses: first.updatedLosses,
    });
    const yearlyLimit = deduct({
      gainPln: 10_000_000,
      loss: { totalLossPln: 8_000_000 },
    }).deductedPln;
    const amounts = [first.deductedPln, second.deductedPln, yearlyLimit];
    assert.deepEqual(amounts, [5_000_000, 3_000_000, 4_000_000]);
    for (const { locale, content } of pages) {
      const text = content.sections.rest.items?.[0] ?? '';
      for (const value of [8_000_000, ...amounts]) {
        assert.ok(text.includes(grouped(locale, value)), `${locale} ${value}`);
      }
    }
  });

  void it('200,000 loss with 60,000 deducted: 140,000 or 100,000', () => {
    const [oneOff, half] = (['one-off', 'half'] as const).map(
      (method) =>
        deduct({
          gainPln: 500_000,
          loss: { totalLossPln: 200_000, alreadyDeductedPln: 60_000, method },
        }).deductedPln,
    );
    assert.deepEqual([oneOff, half], [140_000, 100_000]);
    for (const { locale, content } of pages) {
      const text = content.sections.rest.items?.[1] ?? '';
      for (const value of [200_000, 60_000, oneOff, half]) {
        assert.ok(text.includes(grouped(locale, value)), `${locale} ${value}`);
      }
    }
  });

  void it('losses of 8,000,000 and 6,000,000 allow 10,000,000 together', () => {
    const { deductedPln } = applyLossCarryForward({
      gainPln: 20_000_000,
      currentYear: 2026,
      priorLosses: [
        {
          year: 2024,
          totalLossPln: 8_000_000,
          alreadyDeductedPln: 0,
          method: 'one-off',
        },
        {
          year: 2025,
          totalLossPln: 6_000_000,
          alreadyDeductedPln: 0,
          method: 'one-off',
        },
      ],
    });
    assert.equal(deductedPln, 10_000_000);
  });

  void it('one-off gives no less than 50% up to a 10,000,000 loss', () => {
    assert.deepEqual(byMethod(100_000, 50_000), [50_000, 50_000]);
    for (const loss of [100_000, 8_000_000, 10_000_000]) {
      const [half, oneOff] = byMethod(loss, 20_000_000);
      assert.ok(oneOff >= half);
      assert.ok(loss - oneOff <= loss / 2);
    }
    assert.deepEqual(byMethod(12_000_000, 20_000_000), [6_000_000, 5_000_000]);
  });

  void it('up to 50% leaves the one-off right unused', () => {
    const loss = { totalLossPln: 100_000, method: 'one-off' as const };
    const atHalf = deduct({ gainPln: 50_000, loss });
    assert.notEqual(atHalf.updatedLosses[0].oneOffUsed, true);
    const above = deduct({ gainPln: 50_001, loss });
    assert.equal(above.updatedLosses[0].oneOffUsed, true);
  });
});

void describe('prior-year losses guide: years and form fields', () => {
  void it('the window table follows the engine', () => {
    for (const { locale, content } of pages) {
      const { rows } = content.tables.window;
      const [halfOnly, both] = [rows[0][2], rows[1][2]];
      assert.notEqual(halfOnly, both);
      for (const [lossYear, years, methods] of rows) {
        const year = Number(lossYear);
        const last = year + LOSS_CARRY_FORWARD_YEARS;
        assert.equal(years, `${year + 1}–${last}`, locale);
        assert.equal(
          methods,
          year >= ONE_OFF_FIRST_LOSS_YEAR ? both : halfOnly,
          `${locale} ${lossYear}`,
        );
        const inYear = (current: number) =>
          deduct({
            gainPln: 100_000,
            loss: { year, totalLossPln: 100_000, method: 'one-off' },
            year: current,
          }).deductedPln;
        const allowed = methods === both ? 100_000 : 50_000;
        assert.deepEqual(
          [year, year + 1, last, last + 1].map(inYear),
          [0, allowed, allowed, 0],
          lossYear,
        );
      }
    }
  });

  void it('names the loss field of each PIT-38 edition', () => {
    for (const year of [2021, 2022, 2023, 2024]) {
      assert.equal(pit38Position({ position: 29, year }), 27);
    }
    assert.equal(pit38Position({ position: 29, year: 2025 }), 29);
    for (const { locale, content } of pages) {
      const text = content.sections.klopit.items?.[0] ?? '';
      assert.match(text, /(poz|поз)\. 29.*(poz|поз)\. 27/, locale);
    }
  });
});

void describe('prior-year losses guide: content', () => {
  void it('has the same structure in every language', () => {
    for (const page of pages) {
      assert.deepEqual(shape(page), shape(pages[0]), page.locale);
      // Every paragraph and list item has an entry in the citation lists.
      for (const { id, body, items } of page.sections) {
        const section = page.content.sections[id];
        assert.equal(section.body.length, body.length, id);
        assert.equal(section.items?.length ?? 0, items?.length ?? 0, id);
      }
    }
  });

  void it('fits title, description and opening answer limits', () => {
    for (const { locale, content } of pages) {
      assert.ok(content.metaTitle.length <= 60, `${locale} title`);
      assert.ok(content.metaDescription.length <= 158, `${locale} description`);
      assert.doesNotMatch(content.metaTitle, /20\d\d/, locale);
      const words = content.intro.split(/\s+/).length;
      assert.ok(words >= 40 && words <= 60, `${locale} intro: ${words} words`);
    }
  });
});
