import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pivotRates } from '../src/lib/utils/pivot-rates.js';

void test('an empty day of one NBP table does not hide the rate of the other', () => {
  const tableA = { currency: 'RUB', date: '2022-03-08', rate: 0.033 };
  const emptyB = { currency: 'RUB', date: '2022-03-08', rate: null };
  const emptyA = { currency: 'RUB', date: '2022-03-09', rate: null };
  const tableB = { currency: 'RUB', date: '2022-03-09', rate: 0.0333 };
  for (const records of [
    [tableA, emptyB, emptyA, tableB],
    [emptyB, tableA, tableB, emptyA],
  ]) {
    assert.deepEqual(pivotRates(records), {
      currencies: ['RUB'],
      rows: [
        { date: '2022-03-08', rates: [0.033] },
        { date: '2022-03-09', rates: [0.0333] },
      ],
    });
  }
});

void test('days and currencies are sorted, and gaps stay empty', () => {
  assert.deepEqual(
    pivotRates([
      { currency: 'USD', date: '2025-03-22', rate: null },
      { currency: 'USD', date: '2025-03-21', rate: 3.86 },
      { currency: 'EUR', date: '2025-03-21', rate: 4.18 },
    ]),
    {
      currencies: ['EUR', 'USD'],
      rows: [
        { date: '2025-03-21', rates: [4.18, 3.86] },
        { date: '2025-03-22', rates: [null, null] },
      ],
    },
  );
  assert.deepEqual(pivotRates([]), { currencies: [], rows: [] });
});
