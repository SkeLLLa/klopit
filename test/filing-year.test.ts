// A zone behind Warsaw, so a local-calendar implementation would fail below.
process.env['TZ'] = 'America/New_York';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getFilingYear } from '../src/lib/utils/filing-year.js';

/** Noon UTC is the same calendar day in Warsaw all year round. */
const noon = (isoDay: string): Date => new Date(`${isoDay}T12:00:00Z`);

void describe('getFilingYear', () => {
  const cases = [
    // 30 April 2027 is a Friday: no shift.
    { today: '2026-12-29', year: 2026, deadline: '30.04.2027' },
    { today: '2027-01-01', year: 2026, deadline: '30.04.2027' },
    { today: '2027-04-30', year: 2026, deadline: '30.04.2027' },
    // 30 April 2028 is a Sunday: OP art. 12 § 5 moves the deadline to 2 May.
    { today: '2027-05-01', year: 2027, deadline: '02.05.2028' },
    { today: '2028-04-30', year: 2027, deadline: '02.05.2028' },
    { today: '2028-05-02', year: 2027, deadline: '02.05.2028' },
    { today: '2028-05-03', year: 2028, deadline: '30.04.2029' },
    // 30 April 2033 is a Saturday, 1 May a Sunday and holiday.
    { today: '2033-05-02', year: 2032, deadline: '02.05.2033' },
    { today: '2033-05-03', year: 2033, deadline: '02.05.2034' },
  ];

  for (const { today, year, deadline } of cases) {
    void it(`${today} → PIT-38 for ${String(year)}, due ${deadline}`, () => {
      assert.deepEqual(getFilingYear({ today: noon(today) }), {
        year,
        deadline,
      });
    });
  }

  void it('uses the calendar day in Warsaw', () => {
    // 23:59 on 30 April and 00:00 on 1 May 2027 in Warsaw (UTC+2)
    assert.equal(
      getFilingYear({ today: new Date('2027-04-30T21:59:00Z') }).year,
      2026,
    );
    assert.equal(
      getFilingYear({ today: new Date('2027-04-30T22:00:00Z') }).year,
      2027,
    );
  });
});
