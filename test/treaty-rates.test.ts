import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { calculateDividends } from '../src/core/tax/dividends.js';
import {
  getDividendCreditCapRate,
  TREATY_DIVIDEND_RATE_MAP,
} from '../src/core/tax/treaty-rates.js';

void describe('TREATY_DIVIDEND_RATE_MAP', () => {
  void it('contains US at 15%', () => {
    assert.equal(TREATY_DIVIDEND_RATE_MAP.get('US')?.rate, 0.15);
  });

  void it('contains GB at 10%', () => {
    assert.equal(TREATY_DIVIDEND_RATE_MAP.get('GB')?.rate, 0.1);
  });

  void it('contains DE, FR, NL, IE, CH, CA, NO at 15%', () => {
    for (const code of ['DE', 'FR', 'NL', 'IE', 'CH', 'CA', 'NO']) {
      assert.equal(
        TREATY_DIVIDEND_RATE_MAP.get(code)?.rate,
        0.15,
        `expected ${code} = 0.15`,
      );
    }
  });

  void it('contains JP at 10%', () => {
    assert.equal(TREATY_DIVIDEND_RATE_MAP.get('JP')?.rate, 0.1);
  });

  void it('uses uppercase ISO alpha-2 keys', () => {
    for (const key of TREATY_DIVIDEND_RATE_MAP.keys()) {
      assert.equal(key, key.toUpperCase(), `key ${key} must be uppercase`);
      assert.equal(key.length, 2, `key ${key} must be 2 chars`);
    }
  });

  void it('has no rate above 19%', () => {
    for (const [code, entry] of TREATY_DIVIDEND_RATE_MAP) {
      for (const rate of [entry.rate, entry.earlierRate ?? 0]) {
        assert.ok(rate <= 0.19, `${code}: ${String(rate)} exceeds 19%`);
        assert.ok(rate >= 0, `${code}: ${String(rate)} is negative`);
      }
    }
  });

  void it('has an earlier rate only next to a first year', () => {
    for (const [code, entry] of TREATY_DIVIDEND_RATE_MAP) {
      if (entry.earlierRate !== undefined) assert.ok(entry.fromYear, code);
    }
  });
});

void describe('getDividendCreditCapRate', () => {
  void it('returns treaty rate for known country (US = 15%)', () => {
    assert.equal(getDividendCreditCapRate({ country: 'US', year: 2026 }), 0.15);
  });

  void it('returns treaty rate for GB (10%)', () => {
    assert.equal(getDividendCreditCapRate({ country: 'GB', year: 2026 }), 0.1);
  });

  void it('is case-insensitive on input', () => {
    assert.equal(getDividendCreditCapRate({ country: 'us', year: 2026 }), 0.15);
    assert.equal(getDividendCreditCapRate({ country: 'Us', year: 2026 }), 0.15);
  });

  void it('falls back to 19% for unknown country', () => {
    assert.equal(getDividendCreditCapRate({ country: 'ZZ', year: 2026 }), 0.19);
  });

  void it('falls back to 19% for fallback XX code', () => {
    assert.equal(getDividendCreditCapRate({ country: 'XX', year: 2026 }), 0.19);
  });

  void it('falls back to 19% for empty string', () => {
    assert.equal(getDividendCreditCapRate({ country: '', year: 2026 }), 0.19);
  });

  void it('never exceeds domestic 19% cap', () => {
    for (const code of TREATY_DIVIDEND_RATE_MAP.keys()) {
      assert.ok(
        getDividendCreditCapRate({ country: code, year: 2026 }) <= 0.19,
      );
    }
  });

  void it('uses the 19% cap where no treaty limits the tax of an individual', () => {
    // DZ, NG, UY, ZM: signed, never in force. PK, MT: no percentage limit that
    // applies to a Polish individual.
    for (const country of ['DZ', 'NG', 'UY', 'ZM', 'PK', 'MT']) {
      for (const year of [2021, 2026]) {
        assert.equal(
          getDividendCreditCapRate({ country, year }),
          0.19,
          country,
        );
      }
    }
  });

  void it('applies the Brazilian treaty to dividends paid from 2026', () => {
    assert.equal(getDividendCreditCapRate({ country: 'BR', year: 2025 }), 0.19);
    assert.equal(getDividendCreditCapRate({ country: 'BR', year: 2026 }), 0.15);
    assert.equal(getDividendCreditCapRate({ country: 'BR', year: 2027 }), 0.15);
  });

  void it('caps the credit by the year the dividend was paid', () => {
    // Brazilian dividend of 100 PLN with 19 PLN withheld: 19 creditable in 2025
    // (domestic cap), 15 in 2026 (treaty).
    for (const [year, credit] of [
      [2025, 19],
      [2026, 15],
    ]) {
      const row = {
        symbol: 'VALE3',
        currency: 'PLN',
        date: new Date(year, 5, 15),
        exchangeRate: 1,
        rateUnavailable: false,
      };
      const [result] = calculateDividends({
        dividends: [{ ...row, amount: 100 }],
        withholdingTaxes: [{ ...row, amount: -19 }],
        taxPeriod: {
          year,
          from: new Date(year, 0, 1),
          to: new Date(year, 11, 31),
        },
        symbolCountryMap: new Map([['VALE3', 'BR']]),
      });
      assert.equal(result.deductibleWithholdingPln, credit);
    }
  });

  // Georgia: 1999 treaty 10%, 2021 treaty 5%. Malaysia: the 1977 treaty left
  // nothing to credit, the 2013 treaty 5%. Both new treaties apply from 2024.
  for (const { country, withheld, year, credit, due } of [
    { country: 'GE', withheld: 10, year: 2023, credit: 10, due: 9 },
    { country: 'GE', withheld: 10, year: 2024, credit: 5, due: 14 },
    { country: 'MY', withheld: 5, year: 2023, credit: 0, due: 19 },
    { country: 'MY', withheld: 5, year: 2024, credit: 5, due: 14 },
  ]) {
    void it(`${country} ${String(year)}: 100 PLN, ${String(withheld)} withheld, credit ${String(credit)}, due ${String(due)}`, () => {
      const row = {
        symbol: 'TEST',
        currency: 'PLN',
        date: new Date(year, 5, 15),
        exchangeRate: 1,
        rateUnavailable: false,
      };
      const [result] = calculateDividends({
        dividends: [{ ...row, amount: 100 }],
        withholdingTaxes: [{ ...row, amount: -withheld }],
        taxPeriod: {
          year,
          from: new Date(year, 0, 1),
          to: new Date(year, 11, 31),
        },
        symbolCountryMap: new Map([['TEST', country]]),
        dividendCreditCap: 'treaty',
      });
      assert.equal(result.deductibleWithholdingPln, credit);
      assert.equal(result.taxToPayPln, due);
    });
  }

  void it('returns 10% for Russia (1992 treaty, art. 7)', () => {
    assert.equal(getDividendCreditCapRate({ country: 'RU', year: 2022 }), 0.1);
  });

  void it('keeps US and BY at 15% in every year', () => {
    for (const country of ['US', 'BY']) {
      for (const year of [2021, 2024, 2026]) {
        assert.equal(
          getDividendCreditCapRate({ country, year }),
          0.15,
          country,
        );
      }
    }
  });
});
