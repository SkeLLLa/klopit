import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isNearYearEnd,
  resolveSettlementDate,
} from '../src/core/tax/settlement.js';

type Day = [year: number, month: number, day: number];

const date = ([year, month, day]: Day, hours = 0) =>
  new Date(year, month - 1, day, hours);

void describe('resolveSettlementDate', () => {
  const cases: [name: string, currency: string, trade: Day, settled: Day][] = [
    // KIS 351.2024: sold 29 December 2023, settled 3 January 2024.
    ['PLN over New Year', 'PLN', [2023, 12, 29], [2024, 1, 3]],
    // SEC Rule 15c6-1: T+3 until 5 September 2017.
    ['US T+3', 'USD', [2016, 3, 1], [2016, 3, 4]],
    ['US T+3 over New Year', 'USD', [2015, 12, 29], [2016, 1, 4]],
    ['US last T+3 day', 'USD', [2017, 9, 1], [2017, 9, 7]],
    ['US first T+2 day', 'USD', [2017, 9, 5], [2017, 9, 7]],
    ['US T+2 over Memorial Day', 'USD', [2024, 5, 24], [2024, 5, 29]],
    ['US first T+1 day', 'USD', [2024, 5, 28], [2024, 5, 29]],
    ['US over Juneteenth', 'USD', [2026, 6, 18], [2026, 6, 22]],
    ['US over Good Friday', 'USD', [2026, 4, 2], [2026, 4, 6]],
    ['US over Columbus Day', 'USD', [2026, 10, 9], [2026, 10, 13]],
    ['US over Thanksgiving', 'USD', [2026, 11, 25], [2026, 11, 27]],
    ['US 31 December', 'USD', [2026, 12, 31], [2027, 1, 4]],
    // 4 July 2027 is a Sunday, observed on Monday 5 July.
    ['US Sunday holiday', 'USD', [2027, 7, 2], [2027, 7, 6]],
    // 1 January 2028 and 2022 are Saturdays: Friday 31 December stays open.
    ['US Saturday New Year', 'USD', [2027, 12, 30], [2027, 12, 31]],
    ['US Saturday New Year, T+2', 'USD', [2021, 12, 29], [2021, 12, 31]],
    ['US before Juneteenth was a holiday', 'USD', [2020, 6, 18], [2020, 6, 22]],
    // T+3 until 6 October 2014.
    ['EUR T+3', 'EUR', [2014, 9, 1], [2014, 9, 4]],
    ['EUR last T+3 day', 'EUR', [2014, 10, 3], [2014, 10, 8]],
    ['EUR first T+2 day', 'EUR', [2014, 10, 6], [2014, 10, 8]],
    ['EUR over Easter', 'EUR', [2026, 4, 2], [2026, 4, 8]],
    ['EUR over 1 May', 'EUR', [2026, 4, 30], [2026, 5, 5]],
    ['EUR last T+2 day', 'EUR', [2027, 10, 8], [2027, 10, 12]],
    ['EUR first T+1 day', 'EUR', [2027, 10, 11], [2027, 10, 12]],
    ['EUR over Christmas', 'EUR', [2026, 12, 24], [2026, 12, 29]],
    ['other market, weekends only', 'GBP', [2026, 4, 2], [2026, 4, 6]],
    // Canada: T+1 from 27 May 2024 (CSA Notice 24-101).
    ['CAD last T+2 day', 'CAD', [2024, 5, 24], [2024, 5, 28]],
    ['CAD first T+1 day', 'CAD', [2024, 5, 27], [2024, 5, 28]],
    ['CAD 30 December', 'CAD', [2025, 12, 30], [2025, 12, 31]],
    ['lower-case currency', 'usd', [2026, 6, 18], [2026, 6, 22]],
  ];
  for (const [name, currency, trade, settled] of cases) {
    void it(name, () => {
      assert.deepEqual(
        resolveSettlementDate({
          trade: { currency, datetime: date(trade, 23) },
        }),
        { date: date(settled), estimated: true },
      );
    });
  }

  void it('prefers the settlement date on the row', () => {
    const settlementDate = date([2026, 6, 25]);
    assert.deepEqual(
      resolveSettlementDate({
        trade: {
          currency: 'USD',
          datetime: date([2026, 6, 18]),
          settlementDate,
        },
      }),
      { date: settlementDate, estimated: false },
    );
  });
});

const near = (day: Day) => isNearYearEnd({ date: date(day), currency: 'USD' });

void describe('isNearYearEnd', () => {
  void it('covers three business days on both sides', () => {
    // 2026-12-25 is a holiday, 2027-01-01 too.
    assert.equal(near([2026, 12, 28]), false);
    assert.equal(near([2026, 12, 29]), true);
    assert.equal(near([2026, 12, 31]), true);
    assert.equal(near([2027, 1, 4]), true);
    assert.equal(near([2027, 1, 6]), true);
    assert.equal(near([2027, 1, 7]), false);
    assert.equal(near([2026, 6, 15]), false);
  });
});
