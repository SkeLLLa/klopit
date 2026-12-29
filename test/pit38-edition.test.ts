import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  pit38Edition,
  pit38Position,
  pitZgPosition,
  type Pit38FormField,
} from '../src/lib/utils/pit38-edition.js';

const inYear = (year: number, position: Pit38FormField) =>
  pit38Position({ position, year });

// Expected numbers read from the official PDFs of PIT-38(15) to (18),
// https://www.gov.pl/web/finanse/pit-38.
void describe('pit38Edition', () => {
  void it('maps tax years to form editions', () => {
    const editions = [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027].map(
      (year) => pit38Edition({ year }),
    );
    assert.deepEqual(editions, [undefined, 15, 16, 16, 17, 18, 18, 18]);
  });
});

void describe('pit38Position', () => {
  void it('lowers numbers from poz. 26 on by 2 for 2021 to 2024', () => {
    for (const year of [2021, 2022, 2023, 2024]) {
      assert.equal(inYear(year, 30), 28, 'prior losses');
      assert.equal(inYear(year, 32), 30, 'tax rate');
      assert.equal(inYear(year, 35), 33, 'tax due');
      assert.equal(inYear(year, 47), 45, 'foreign dividends');
      assert.equal(inYear(year, 51), 49, 'tax to pay');
      assert.equal(inYear(year, 64), 62, 'December');
      assert.equal(inYear(year, 66), 64, 'KRS');
      assert.equal(inYear(year, 69), 67, 'OPP consent');
    }
  });

  void it('keeps poz. 6 to 23, and has no poz. 24 and 25 before 2025', () => {
    assert.equal(inYear(2024, 6), 6);
    assert.equal(inYear(2024, 22), 22);
    assert.equal(inYear(2024, 23), 23);
    assert.equal(inYear(2024, 24), undefined);
    assert.equal(inYear(2024, 25), undefined);
    assert.equal(inYear(2024, 26), 24);
  });

  void it('keeps the PIT-38(18) numbers for 2025 and later', () => {
    for (const year of [2025, 2026]) {
      for (const position of [22, 24, 30, 35, 51, 66] as const) {
        assert.equal(inYear(year, position), position);
      }
    }
  });

  void it('gives no numbers before 2021', () => {
    assert.equal(inYear(2020, 22), undefined);
    assert.equal(inYear(2020, 51), undefined);
  });
});

void describe('pitZgPosition', () => {
  void it('numbers fields only from 2023, the first year of PIT/ZG(8)', () => {
    assert.equal(pitZgPosition({ position: 29, year: 2022 }), undefined);
    assert.equal(pitZgPosition({ position: 29, year: 2023 }), 29);
    assert.equal(pitZgPosition({ position: 7, year: 2026 }), 7);
  });
});
