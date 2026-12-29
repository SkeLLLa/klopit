import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { parseIbiText } from '../src/core/parsers/ibi/index.js';
import {
  calculateCapitalGains,
  type CalculateCapitalGainsArgs,
  type CarryInWarning,
  type FlatRateIncome,
} from '../src/core/tax/capital-gains.js';
import { resolveSettlementDate } from '../src/core/tax/settlement.js';
import type {
  CalculationNotice,
  EnrichedCarryInPosition,
  EnrichedCorporateAction,
  EnrichedTrade,
  TaxPeriod,
} from '../src/core/types.js';

const RSU_TEXT = readFileSync(
  new URL('./fixtures/ibi-rsu-sample.txt', import.meta.url),
  'utf8',
);

const taxPeriod2024: TaxPeriod = {
  year: 2024,
  from: new Date(2024, 0, 1),
  to: new Date(2024, 11, 31),
};

function makeTrade(overrides: Partial<EnrichedTrade>): EnrichedTrade {
  return {
    symbol: 'AAPL',
    currency: 'USD',
    datetime: new Date(2024, 5, 15),
    quantity: 100,
    price: 150,
    proceeds: 0,
    commission: 1,
    commissionCurrency: 'USD',
    type: 'buy',
    exchangeRate: 4.0,
    commissionExchangeRate: 4.0,
    rateUnavailable: false,
    ...overrides,
  };
}

void describe('calculateCapitalGains', () => {
  void it('returns empty array for empty inputs', () => {
    const result = calculateCapitalGains({
      trades: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    assert.deepEqual(result, []);
  });

  void it('calculates simple buy and sell', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 15),
      quantity: 100,
      price: 150,
      proceeds: 0,
      type: 'buy',
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 15),
      quantity: 100,
      price: 160,
      proceeds: 16000,
      type: 'sell',
      exchangeRate: 4.1,
      commissionExchangeRate: 4.1,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    assert.equal(result.length, 2);

    // Buy result
    assert.equal(result[0].type, 'buy');
    assert.equal(result[0].proceedsPln, 0);
    assert.equal(result[0].taxPln, 0);

    // Sell result
    const sellResult = result[1];
    assert.equal(sellResult.type, 'sell');
    // proceedsPln is gross: 16000 * 4.1 = 65600 (sell commission is a cost)
    assert.ok(
      Math.abs(sellResult.proceedsPln - 65600) < 0.01,
      `proceedsPln: ${String(sellResult.proceedsPln)}`,
    );
    // costPln = lots 60004 + sell commission 1*4.1 = 60008.1
    assert.ok(
      Math.abs(sellResult.costPln - 60008.1) < 0.01,
      `costPln: ${String(sellResult.costPln)}`,
    );
    assert.ok(
      Math.abs(sellResult.gainLossPln - (65595.9 - 60004)) < 0.01,
      `gainLoss: ${String(sellResult.gainLossPln)}`,
    );
    // taxPln = gainLossPln * 0.19 (profitable sell)
    assert.ok(
      Math.abs(sellResult.taxPln - sellResult.gainLossPln * 0.19) < 0.001,
      `taxPln: ${String(sellResult.taxPln)}`,
    );
  });

  void it('applies FIFO ordering (first lot consumed first)', () => {
    const buy1 = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 50,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const buy2 = makeTrade({
      datetime: new Date(2024, 1, 10),
      quantity: 50,
      price: 200,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 50,
      price: 150,
      proceeds: 7500,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy1, buy2, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    // FIFO: uses buy1 (price 100), costPln = 50 * 100 * 4.0 = 20000
    assert.ok(
      Math.abs(sellResult.costPln - 20000) < 0.01,
      `costPln: ${String(sellResult.costPln)}`,
    );
  });

  void it('handles partial lot consumption', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 100,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell1 = makeTrade({
      datetime: new Date(2024, 3, 10),
      quantity: 60,
      price: 120,
      proceeds: 7200,
      type: 'sell',
      commission: 0,
    });
    const sell2 = makeTrade({
      datetime: new Date(2024, 6, 10),
      quantity: 40,
      price: 130,
      proceeds: 5200,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell1, sell2],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sells = result.filter((r) => r.type === 'sell');
    assert.equal(sells.length, 2);
    // Both use price 100, rate 4.0 → cost per share = 400 PLN
    assert.ok(Math.abs(sells[0].costPln - 24000) < 0.01); // 60 * 400
    assert.ok(Math.abs(sells[1].costPln - 16000) < 0.01); // 40 * 400
  });

  void it('applies stock split before trade on same datetime', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 10,
      price: 1000,
      type: 'buy',
      commission: 0,
    });
    const split: EnrichedCorporateAction = {
      type: 'stock-split',
      symbol: 'AAPL',
      datetime: new Date(2024, 5, 10),
      numerator: 10,
      denominator: 1,
      cashExchangeRate: 0,
      cashRateUnavailable: false,
    };
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 100,
      price: 110,
      proceeds: 11000,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [split],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    // After 10:1 split: 100 shares, cost per share = 1000*4.0/10 = 400
    // costPln = 100 * 400 = 40000
    assert.ok(
      Math.abs(sellResult.costPln - 40000) < 0.01,
      `costPln: ${String(sellResult.costPln)}`,
    );
  });

  void it('filters results by tax period', () => {
    const buy = makeTrade({
      datetime: new Date(2023, 5, 10), // Before 2024
      quantity: 100,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10), // In 2024
      quantity: 100,
      price: 120,
      proceeds: 12000,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    // Buy is outside tax period — not in results
    // Sell is inside — in results
    assert.equal(result.length, 1);
    assert.equal(result[0].type, 'sell');
    // Cost still uses the 2023 buy (FIFO state maintained)
    assert.ok(
      Math.abs(result[0].costPln - 40000) < 0.01,
      `costPln: ${String(result[0].costPln)}`,
    );
  });

  void it('includes sell trades on the tax-period end date after midnight', () => {
    const buy = makeTrade({
      datetime: new Date(2025, 11, 30, 10, 0, 0),
      quantity: 10,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2025, 11, 31, 15, 30, 0),
      quantity: 10,
      price: 120,
      proceeds: 1200,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: {
        year: 2025,
        from: new Date(2025, 0, 1),
        to: new Date(2025, 11, 31),
      },
    });

    const sells = result.filter((row) => row.type === 'sell');
    assert.equal(sells.length, 1);
    assert.equal(sells[0].datetime.getDate(), 31);
  });

  void it('flags a sell from a carry-in with missing cost (cost 0)', () => {
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 50,
      price: 120,
      proceeds: 6000,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [sell],
      corporateActions: [],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 100,
          year: 2023,
          costPln: 0,
          rateUnavailable: false,
          costMissing: true,
        },
      ],
      taxPeriod: taxPeriod2024,
    });

    assert.equal(result.length, 1);
    assert.equal(result[0].costPln, 0);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('matches carry-in keyed by symbol to a sell keyed by ISIN', () => {
    const result = calculateCapitalGains({
      trades: [
        makeTrade({
          type: 'sell',
          isin: 'US0378331005',
          quantity: 10,
          price: 200,
          proceeds: 2000,
          datetime: new Date(2024, 2, 1),
        }),
      ],
      corporateActions: [],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 25,
          year: 2023,
          costPln: 0,
          rateUnavailable: false,
          costMissing: true,
        },
      ],
      taxPeriod: taxPeriod2024,
    });
    // before fix: throws /No buy lots available for AAPL \(US0378331005\)/
    assert.equal(result.length, 1);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('deducts carry-in acquisition cost in the year of sale', () => {
    const result = calculateCapitalGains({
      trades: [
        makeTrade({
          type: 'sell',
          quantity: 10,
          price: 200,
          proceeds: 2000,
          commission: 0,
          exchangeRate: 4,
          datetime: new Date(2024, 2, 1),
        }),
      ],
      corporateActions: [],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 10,
          year: 2023,
          acquisitionDate: new Date(2023, 4, 10),
          costBasis: 1500,
          currency: 'USD',
          costPln: 6000,
          rateUnavailable: false,
          costMissing: false,
        },
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result[0].proceedsPln, 8000);
    assert.equal(result[0].costPln, 6000); // before fix: 0
    assert.equal(result[0].gainLossPln, 2000);
    assert.equal(result[0].costBasisMissing, undefined);
  });

  void it('orders carry-in and imported prior-year buys by acquisition date (FIFO)', () => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        makeTrade({
          type: 'buy',
          quantity: 5,
          price: 10,
          commission: 0,
          exchangeRate: 4, // 40 PLN/share
          datetime: new Date(2023, 2, 1),
        }),
        makeTrade({
          type: 'sell',
          quantity: 5,
          price: 20,
          proceeds: 100,
          commission: 0,
          exchangeRate: 4,
          datetime: new Date(2024, 2, 1),
        }),
      ],
      corporateActions: [],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 10,
          year: 2023,
          acquisitionDate: new Date(2023, 5, 1),
          costPln: 500, // 50 PLN/share
          rateUnavailable: false,
          costMissing: false,
        },
      ],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    // netPriorQty=5 < carry-in 10 -> residual 5 seeded at 2023-06-01; the
    // sell consumes the 2023-03-01 lot first.
    const sells = result.filter((r) => r.type === 'sell');
    assert.equal(sells.length, 1);
    assert.equal(sells[0].costPln, 200);
    const overlap = warnings.find((w) => w.kind === 'carry-in-overlap');
    assert.equal(
      overlap?.kind === 'carry-in-overlap' && overlap.coveredQuantity,
      5,
    );
    // The row had a cost and was only partly seeded: its cost was pro-rated.
    assert.ok(warnings.some((w) => w.kind === 'carry-in-cost-prorated'));
  });

  void it('does not double count carry-in covered by imported prior-year trades', () => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        makeTrade({
          type: 'buy',
          quantity: 10,
          datetime: new Date(2023, 3, 1),
        }),
        makeTrade({
          type: 'sell',
          quantity: 15,
          proceeds: 3000,
          datetime: new Date(2024, 3, 1),
        }),
      ],
      corporateActions: [],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 10,
          year: 2023,
          costPln: 0,
          rateUnavailable: false,
          costMissing: true,
        },
      ],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    const shortSell = result.find((r) => r.type === 'sell');
    assert.equal(shortSell?.costBasisMissing, true);
    assert.ok(warnings.some((w) => w.kind === 'shortfall-add-carry-in'));
  });

  void it('keeps cost 0 without flag when user confirmed zero cost (RSU)', () => {
    const result = calculateCapitalGains({
      trades: [
        makeTrade({
          type: 'sell',
          quantity: 10,
          proceeds: 2000,
          commission: 0,
          datetime: new Date(2024, 3, 1),
        }),
      ],
      corporateActions: [],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 10,
          year: 2022,
          costBasisSource: 'zero-confirmed',
          costPln: 0,
          rateUnavailable: false,
          costMissing: false,
        },
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result[0].costPln, 0);
    assert.equal(result[0].costBasisMissing, undefined);
  });

  void it('carries costMissing through a stock split', () => {
    const split: EnrichedCorporateAction = {
      type: 'stock-split',
      symbol: 'AAPL',
      datetime: new Date(2024, 1, 1),
      numerator: 2,
      denominator: 1,
      cashExchangeRate: 0,
      cashRateUnavailable: false,
    };
    const result = calculateCapitalGains({
      trades: [
        makeTrade({
          type: 'sell',
          quantity: 20,
          proceeds: 2000,
          datetime: new Date(2024, 3, 1),
        }),
      ],
      corporateActions: [split],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 10,
          year: 2023,
          costPln: 0,
          rateUnavailable: false,
          costMissing: true,
        },
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('does not re-apply a pre-period split to an end-of-year carry-in quantity', () => {
    // Carry-in acquired 2022 at 1000 PLN total for what is 20 shares at the
    // end of 2023 (after a 2:1 split in mid-2023).
    const split: EnrichedCorporateAction = {
      type: 'stock-split',
      symbol: 'AAPL',
      datetime: new Date(2023, 6, 1),
      numerator: 2,
      denominator: 1,
      cashExchangeRate: 0,
      cashRateUnavailable: false,
    };
    const result = calculateCapitalGains({
      trades: [
        makeTrade({
          type: 'sell',
          quantity: 20,
          proceeds: 2000,
          commission: 0,
          datetime: new Date(2024, 3, 1),
        }),
      ],
      corporateActions: [split],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 20,
          year: 2023,
          acquisitionDate: new Date(2022, 0, 10),
          costPln: 1000,
          rateUnavailable: false,
          costMissing: false,
        },
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    assert.ok(Math.abs(result[0].costPln - 1000) < 1e-9);
  });

  void it('handles commission in different currency', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 10,
      price: 100,
      type: 'buy',
      commission: 5,
      commissionCurrency: 'GBP',
      exchangeRate: 4.0,
      commissionExchangeRate: 5.2, // GBP rate
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 10,
      price: 120,
      proceeds: 1200,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    // Cost per share PLN = 100 * 4.0 = 400
    // Commission per share PLN = (5 * 5.2) / 10 = 2.6
    // Total cost = 10 * (400 + 2.6) = 4026
    assert.ok(
      Math.abs(sellResult.costPln - 4026) < 0.01,
      `costPln: ${String(sellResult.costPln)}`,
    );
  });

  void it('propagates rateUnavailable flag', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 10,
      price: 100,
      type: 'buy',
      rateUnavailable: true,
      exchangeRate: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    assert.equal(result[0].rateUnavailable, true);
  });

  void it('flags a sell of more shares than available instead of throwing', () => {
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 100,
      price: 120,
      proceeds: 12000,
      type: 'sell',
    });

    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    const shortSell = result.find((r) => r.type === 'sell');
    assert.equal(shortSell?.costBasisMissing, true);
    assert.ok(warnings.some((w) => w.kind === 'shortfall-add-carry-in'));
  });

  void it('uses ISIN as lot key when available', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      symbol: 'AAPL',
      isin: 'US0378331005',
      quantity: 50,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      symbol: 'AAPL',
      isin: 'US0378331005',
      quantity: 50,
      price: 120,
      proceeds: 6000,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    assert.ok(
      Math.abs(sellResult.costPln - 20000) < 0.01,
      `costPln: ${String(sellResult.costPln)}`,
    );
  });

  void it('handles merger with cost basis transfer', () => {
    const buy = makeTrade({
      symbol: 'MAG',
      isin: 'CA55903Q1046',
      datetime: new Date(2024, 0, 10),
      quantity: 30,
      price: 20,
      type: 'buy',
      commission: 0,
    });
    const merger: EnrichedCorporateAction = {
      type: 'merger',
      symbol: 'MAG',
      isin: 'CA55903Q1046',
      datetime: new Date(2024, 8, 8),
      numerator: 0,
      denominator: 0,
      targetSymbol: 'PAAS',
      targetIsin: 'CA6979001089',
      conversionRatio: 0.58844257,
      cashPerShare: 0,
      cashCurrency: 'USD',
      cashExchangeRate: 0,
      cashRateUnavailable: false,
    };
    const sell = makeTrade({
      symbol: 'PAAS',
      isin: 'CA6979001089',
      datetime: new Date(2024, 10, 10),
      quantity: 17,
      price: 30,
      proceeds: 510,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [merger],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find(
      (r) => r.type === 'sell' && r.symbol === 'PAAS',
    );
    assert.ok(sellResult, 'Should have a sell result for PAAS');
    // Cost basis was transferred from MAG
    assert.ok(sellResult.costPln > 0, 'Cost should be > 0 (transferred)');
  });

  void it('taxPln is zero for loss sell', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 100,
      price: 200,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 100,
      price: 100,
      proceeds: 10000,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    assert.ok(sellResult.gainLossPln < 0, 'Should be a loss');
    assert.equal(sellResult.taxPln, 0, 'taxPln should be 0 for a loss');
  });

  void it('treats bond trades same as stock trades', () => {
    // Bonds use same FIFO — just buy/sell with different prices
    const buy = makeTrade({
      symbol: 'BOND123',
      datetime: new Date(2024, 0, 10),
      quantity: 5000,
      price: 0.6,
      type: 'buy',
      commission: 10,
    });
    const sell = makeTrade({
      symbol: 'BOND123',
      datetime: new Date(2024, 5, 10),
      quantity: 5000,
      price: 0.65,
      proceeds: 3250,
      type: 'sell',
      commission: 10,
    });

    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    assert.ok(sellResult.gainLossPln !== 0, 'Should have non-zero gain');
  });

  /**
   * FIFO across ESPP grants is semantically wrong — each grant is tracked
   * independently at the broker and can be bought/sold in any interleaving
   * relative to other grants. With `lotId` set per order, the FIFO engine
   * isolates each grant's buy/sell into its own queue, so per-transaction P&L
   * in the data table and dashboard reflects each order's own cost basis.
   */
  void it('partitions FIFO by lotId so ESPP grants do not commingle (same-day sells)', () => {
    const buy71 = makeTrade({
      datetime: new Date(2025, 7, 31),
      symbol: 'TSLA',
      quantity: 71,
      price: 119.92,
      proceeds: 119.92 * 71,
      type: 'buy',
      commission: 0,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: '1000001',
    });
    const buy146 = makeTrade({
      datetime: new Date(2026, 1, 28),
      symbol: 'TSLA',
      quantity: 146,
      price: 59.89,
      proceeds: 59.89 * 146,
      type: 'buy',
      commission: 0,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: '2000002',
    });
    // Both sells share the exact same datetime. With lotId partitioning,
    // each one consumes only its own grant's buy lot regardless of
    // input array order.
    const sell146 = makeTrade({
      datetime: new Date(2026, 2, 30),
      symbol: 'TSLA',
      quantity: 146,
      price: 87.21,
      proceeds: 146 * 87.21,
      type: 'sell',
      commission: 17.11,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: '2000002',
    });
    const sell71 = makeTrade({
      datetime: new Date(2026, 2, 30),
      symbol: 'TSLA',
      quantity: 71,
      price: 87.21,
      proceeds: 71 * 87.21,
      type: 'sell',
      commission: 10.19,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: '1000001',
    });

    const result = calculateCapitalGains({
      trades: [buy71, buy146, sell146, sell71],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: {
        year: 2026,
        from: new Date(2026, 0, 1),
        to: new Date(2026, 11, 31),
      },
    });

    const sells = result.filter((r) => r.type === 'sell');
    assert.equal(sells.length, 2);
    const s71 = sells.find((s) => s.quantity === 71);
    const s146 = sells.find((s) => s.quantity === 146);
    assert.ok(s71 && s146);

    // 71-share sell consumes the 71-share grant (cost 119.92 > proceeds 87.21) → loss.
    assert.ok(
      s71.gainLossPln < 0,
      `71-share sell should be a loss; got ${String(s71.gainLossPln)}`,
    );
    // 146-share sell consumes the 146-share grant (cost 59.89 < proceeds 87.21) → gain.
    assert.ok(
      s146.gainLossPln > 0,
      `146-share sell should be a gain; got ${String(s146.gainLossPln)}`,
    );
  });

  /**
   * Covers the user-described interleaved case: one grant is bought early and
   * sold late, while a second grant is bought and sold in between. A global
   * FIFO would consume the first grant's lot for the interleaved sell; with
   * `lotId` partitioning, each sell hits its own grant.
   */
  void it('partitions FIFO by lotId across interleaved grant timelines', () => {
    const buyA = makeTrade({
      datetime: new Date(2024, 7, 31), // Aug 2024
      symbol: 'TSLA',
      quantity: 50,
      price: 100,
      proceeds: 5000,
      type: 'buy',
      commission: 0,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: 'A',
    });
    const buyB = makeTrade({
      datetime: new Date(2024, 10, 15), // Nov 2024
      symbol: 'TSLA',
      quantity: 30,
      price: 200,
      proceeds: 6000,
      type: 'buy',
      commission: 0,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: 'B',
    });
    // B is bought and sold before A is sold.
    const sellB = makeTrade({
      datetime: new Date(2024, 11, 5), // Dec 2024
      symbol: 'TSLA',
      quantity: 30,
      price: 250,
      proceeds: 7500,
      type: 'sell',
      commission: 0,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: 'B',
    });
    const sellA = makeTrade({
      datetime: new Date(2024, 11, 20), // Dec 2024
      symbol: 'TSLA',
      quantity: 50,
      price: 80, // sold at a loss
      proceeds: 4000,
      type: 'sell',
      commission: 0,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
      lotId: 'A',
    });

    const result = calculateCapitalGains({
      trades: [buyA, buyB, sellB, sellA],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sells = result.filter((r) => r.type === 'sell');
    const rB = sells.find((s) => s.quantity === 30);
    const rA = sells.find((s) => s.quantity === 50);
    assert.ok(rA && rB);

    // B: 30 @ 250 - 30 @ 200 = +50/share * 4.0 = +1500 × 30/30 → +6000 PLN
    // Cost B: 30 × 200 × 4.0 = 24000 PLN; Proceeds B: 30 × 250 × 4.0 = 30000 PLN; Gain: 6000 PLN.
    assert.ok(
      Math.abs(rB.costPln - 24000) < 0.01,
      `B cost should come from grant B only (price 200); got ${String(rB.costPln)}`,
    );
    assert.ok(
      Math.abs(rB.gainLossPln - 6000) < 0.01,
      `B gain: ${String(rB.gainLossPln)}`,
    );

    // A: Cost 50 × 100 × 4.0 = 20000 PLN; Proceeds 50 × 80 × 4.0 = 16000 PLN; Loss: -4000 PLN.
    assert.ok(
      Math.abs(rA.costPln - 20000) < 0.01,
      `A cost should come from grant A only (price 100); got ${String(rA.costPln)}`,
    );
    assert.ok(
      Math.abs(rA.gainLossPln - -4000) < 0.01,
      `A loss: ${String(rA.gainLossPln)}`,
    );
  });
});

void describe('calculateCapitalGains — cross-year FIFO', () => {
  /**
   * Buy in tax year N-1 (2023), sell in tax year N (2024). The buy trade's
   * datetime falls before taxPeriod.from, so it is excluded from results but
   * must still seed the FIFO queue with the correct PLN cost basis. The sell
   * result must reflect that prior-year cost.
   *
   * ```text
   * Buy:  100 shares, price 150 USD, rate 4.0 PLN/USD, no commission → costPln = 60 000
   * Sell: 100 shares, price 180 USD, rate 4.2 PLN/USD, no commission
   *       proceedsPln = 100 * 180 * 4.2 = 75 600
   *       gainLossPln = 75 600 - 60 000 = 15 600
   *       taxPln      = 15 600 * 0.19   =  2 964
   * ```
   */
  void it('sell in year N uses cost basis from buy in year N-1', () => {
    const buyPriorYear = makeTrade({
      datetime: new Date(2023, 8, 15), // Sep 2023 — before taxPeriod2024.from
      quantity: 100,
      price: 150,
      proceeds: 0,
      type: 'buy',
      commission: 0,
      exchangeRate: 4.0,
      commissionExchangeRate: 4.0,
    });
    const sellCurrentYear = makeTrade({
      datetime: new Date(2024, 5, 20), // Jun 2024 — inside taxPeriod2024
      quantity: 100,
      price: 180,
      proceeds: 18000,
      type: 'sell',
      commission: 0,
      exchangeRate: 4.2,
      commissionExchangeRate: 4.2,
    });

    const result = calculateCapitalGains({
      trades: [buyPriorYear, sellCurrentYear],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    // Only the sell falls within taxPeriod2024 → one result
    assert.equal(result.length, 1);
    assert.equal(result[0].type, 'sell');

    // proceedsPln = 18000 * 4.2 = 75 600
    assert.ok(
      Math.abs(result[0].proceedsPln - 75600) < 0.01,
      `proceedsPln: ${String(result[0].proceedsPln)}`,
    );
    // costPln = 100 * 150 * 4.0 = 60 000 (prior-year FIFO lot)
    assert.ok(
      Math.abs(result[0].costPln - 60000) < 0.01,
      `costPln: ${String(result[0].costPln)}`,
    );
    // gainLossPln = 75 600 − 60 000 = 15 600
    assert.ok(
      Math.abs(result[0].gainLossPln - 15600) < 0.01,
      `gainLossPln: ${String(result[0].gainLossPln)}`,
    );
    // taxPln = 15 600 * 0.19 = 2 964
    assert.ok(
      Math.abs(result[0].taxPln - 2964) < 0.01,
      `taxPln: ${String(result[0].taxPln)}`,
    );
  });

  void it('tolerates float-precision residue when consuming buy lots', () => {
    // 0.1 + 0.2 === 0.30000000000000004 in IEEE-754. Two buys of 0.1 and 0.2
    // followed by a sell of (0.1 + 0.2) used to throw "Insufficient buy lots"
    // because remainingQty after the second lot was ~4e-17, not zero.
    const buy1 = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 0.1,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const buy2 = makeTrade({
      datetime: new Date(2024, 0, 11),
      quantity: 0.2,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 0.1 + 0.2,
      price: 120,
      proceeds: (0.1 + 0.2) * 120,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy1, buy2, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    // costPln = 0.3 * 100 * 4.0 = 120
    assert.ok(
      Math.abs(sellResult.costPln - 120) < 0.01,
      `costPln: ${String(sellResult.costPln)}`,
    );
  });

  void it('still flags a real shortfall beyond epsilon tolerance', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 10,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 11, // 1 share over what was bought — real shortfall
      price: 120,
      proceeds: 1320,
      type: 'sell',
      commission: 0,
    });

    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    const shortSell = result.find((r) => r.type === 'sell');
    assert.equal(shortSell?.costBasisMissing, true);
    assert.ok(warnings.some((w) => w.kind === 'shortfall-add-carry-in'));
  });

  void it('handles IBKR fractional-share quantities (4 decimals)', () => {
    // IBKR allows fractional shares with up to 4 decimal places, e.g. 1.2345.
    // Summing them accumulates IEEE-754 drift:
    //   1.2345 + 2.3456 + 3.4567 === 7.0367999999999995
    // FIFO must still consume all three lots cleanly.
    const buy1 = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 1.2345,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const buy2 = makeTrade({
      datetime: new Date(2024, 0, 11),
      quantity: 2.3456,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const buy3 = makeTrade({
      datetime: new Date(2024, 0, 12),
      quantity: 3.4567,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const totalQty = 1.2345 + 2.3456 + 3.4567; // 7.0367999999999995
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: totalQty,
      price: 120,
      proceeds: totalQty * 120,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy1, buy2, buy3, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sellResult = result.find((r) => r.type === 'sell');
    assert.ok(sellResult, 'Expected a sell result');
    // costPln = 7.0368 * 100 * 4.0 = 2814.72
    assert.ok(
      Math.abs(sellResult.costPln - 2814.72) < 0.01,
      `costPln: ${String(sellResult.costPln)}`,
    );
    // proceedsPln = totalQty * 120 * 4.0 = 7.0368 * 480 = 3377.664
    assert.ok(
      Math.abs(sellResult.proceedsPln - 3377.664) < 0.01,
      `proceedsPln: ${String(sellResult.proceedsPln)}`,
    );
  });

  void it('handles fractional partial lot consumption with correct cost basis', () => {
    // Buy fractional shares at different prices, sell partial across lots.
    // FIFO must split lot2 cleanly and preserve the remainder.
    const buy1 = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 1.2345,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const buy2 = makeTrade({
      datetime: new Date(2024, 0, 11),
      quantity: 2.3456,
      price: 200,
      type: 'buy',
      commission: 0,
    });
    const sell1 = makeTrade({
      datetime: new Date(2024, 3, 10),
      quantity: 2, // consumes all of buy1 (1.2345) + 0.7655 of buy2
      price: 150,
      proceeds: 300,
      type: 'sell',
      commission: 0,
    });
    const sell2 = makeTrade({
      datetime: new Date(2024, 4, 10),
      quantity: 1.5801, // 2.3456 - 0.7655 = 1.5801, all from buy2 remainder
      price: 160,
      proceeds: 1.5801 * 160,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy1, buy2, sell1, sell2],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sells = result.filter((r) => r.type === 'sell');
    assert.equal(sells.length, 2);
    // sell1 cost = 1.2345 * 100 * 4 + 0.7655 * 200 * 4 = 493.8 + 612.4 = 1106.2
    assert.ok(
      Math.abs(sells[0].costPln - 1106.2) < 0.01,
      `sell1 costPln: ${String(sells[0].costPln)}`,
    );
    // sell2 cost = 1.5801 * 200 * 4 = 1264.08
    assert.ok(
      Math.abs(sells[1].costPln - 1264.08) < 0.01,
      `sell2 costPln: ${String(sells[1].costPln)}`,
    );
  });

  void it('detects real fractional shortfall below 1 share', () => {
    // Don't let epsilon mask genuine fractional shortfall.
    // Buy 1.2345, sell 1.2346 — 0.0001 short, must throw.
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 1.2345,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 1.2346,
      price: 120,
      proceeds: 148.152,
      type: 'sell',
      commission: 0,
    });

    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    const shortSell = result.find((r) => r.type === 'sell');
    assert.equal(shortSell?.costBasisMissing, true);
    assert.ok(warnings.some((w) => w.kind === 'shortfall-add-carry-in'));
  });

  void it('detects tiny real shortfall on large share quantities', () => {
    // The scaled epsilon is capped, so a 0.0001-share shortfall remains
    // visible even when the sell quantity is large.
    const buy = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 100_000,
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 10),
      quantity: 100_000.0001,
      price: 120,
      proceeds: 12_000_000.012,
      type: 'sell',
      commission: 0,
    });

    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    const shortSell = result.find((r) => r.type === 'sell');
    assert.equal(shortSell?.costBasisMissing, true);
    assert.ok(warnings.some((w) => w.kind === 'shortfall-add-carry-in'));
  });

  void it('treats lot remainder within epsilon as fully consumed', () => {
    // Sell qty equal to lot qty up to float drift — lot must be removed,
    // not left as a near-zero ghost lot that breaks subsequent FIFO.
    const buy1 = makeTrade({
      datetime: new Date(2024, 0, 10),
      quantity: 0.1 + 0.2, // 0.30000000000000004
      price: 100,
      type: 'buy',
      commission: 0,
    });
    const buy2 = makeTrade({
      datetime: new Date(2024, 0, 11),
      quantity: 1,
      price: 200,
      type: 'buy',
      commission: 0,
    });
    const sell1 = makeTrade({
      datetime: new Date(2024, 3, 10),
      quantity: 0.3, // exact 0.3, leaves ~4e-17 in lot1
      price: 110,
      proceeds: 33,
      type: 'sell',
      commission: 0,
    });
    const sell2 = makeTrade({
      datetime: new Date(2024, 4, 10),
      quantity: 1, // must come from buy2 at price 200, not the ghost lot1
      price: 220,
      proceeds: 220,
      type: 'sell',
      commission: 0,
    });

    const result = calculateCapitalGains({
      trades: [buy1, buy2, sell1, sell2],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    const sells = result.filter((r) => r.type === 'sell');
    assert.equal(sells.length, 2);
    // sell2 uses buy2: 1 * 200 * 4.0 = 800
    assert.ok(
      Math.abs(sells[1].costPln - 800) < 0.01,
      `sell2 costPln: ${String(sells[1].costPln)}`,
    );
  });
});

void describe('calculateCapitalGains — missing rate propagation', () => {
  void it('flags a sell whose FIFO lot came from a rate-less buy outside the tax year', () => {
    const buy = makeTrade({
      datetime: new Date(2023, 5, 1),
      quantity: 10,
      price: 100,
      commission: 0,
      exchangeRate: 0,
      commissionExchangeRate: 0,
      rateUnavailable: true,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 1),
      type: 'sell',
      quantity: 10,
      price: 120,
      proceeds: 1200,
      commission: 0,
    });
    const [res] = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(res.type, 'sell');
    assert.equal(res.costPln, 0);
    assert.equal(res.rateUnavailable, true);
    assert.equal(res.costRateUnavailable, true);
  });

  void it('propagates the flag through a stock split', () => {
    const buy = makeTrade({
      datetime: new Date(2023, 0, 10),
      quantity: 10,
      price: 100,
      commission: 0,
      exchangeRate: 0,
      rateUnavailable: true,
    });
    const split: EnrichedCorporateAction = {
      type: 'stock-split',
      symbol: 'AAPL',
      datetime: new Date(2023, 6, 1),
      numerator: 2,
      denominator: 1,
      cashExchangeRate: 0,
      cashRateUnavailable: false,
    };
    const sell = makeTrade({
      datetime: new Date(2024, 2, 1),
      type: 'sell',
      quantity: 20,
      price: 60,
      proceeds: 1200,
      commission: 0,
    });
    const res = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [split],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(res.find((r) => r.type === 'sell')?.rateUnavailable, true);
  });

  void it('propagates the flag through a merger to the cash sell and new lots', () => {
    const buy = makeTrade({
      symbol: 'OLD',
      datetime: new Date(2023, 0, 10),
      quantity: 10,
      price: 100,
      commission: 0,
      exchangeRate: 0,
      rateUnavailable: true,
    });
    const merger: EnrichedCorporateAction = {
      type: 'merger',
      symbol: 'OLD',
      numerator: 0,
      denominator: 0,
      targetSymbol: 'NEW',
      datetime: new Date(2024, 2, 1),
      conversionRatio: 1,
      cashPerShare: 5,
      cashCurrency: 'USD',
      newSharesValue: 1000,
      cashExchangeRate: 4,
      cashRateUnavailable: false,
    };
    const sell = makeTrade({
      symbol: 'NEW',
      datetime: new Date(2024, 5, 1),
      type: 'sell',
      quantity: 10,
      price: 120,
      proceeds: 1200,
      commission: 0,
    });
    const res = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [merger],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    const cashSell = res.find((r) => r.source === 'corporate-action');
    const newSell = res.find((r) => r.symbol === 'NEW');
    assert.ok(cashSell);
    assert.ok(newSell);
    assert.equal(cashSell.rateUnavailable, true);
    assert.equal(cashSell.costRateUnavailable, true);
    assert.equal(newSell.rateUnavailable, true);
    assert.equal(newSell.costRateUnavailable, true);
  });

  void it('only flags sells that actually consume the rate-less lot', () => {
    const okBuy = makeTrade({
      datetime: new Date(2023, 0, 1),
      quantity: 5,
      price: 100,
      commission: 0,
    });
    const badBuy = makeTrade({
      datetime: new Date(2023, 1, 1),
      quantity: 5,
      price: 100,
      commission: 0,
      exchangeRate: 0,
      rateUnavailable: true,
    });
    const s1 = makeTrade({
      datetime: new Date(2024, 0, 10),
      type: 'sell',
      quantity: 5,
      price: 110,
      proceeds: 550,
      commission: 0,
    });
    const s2 = makeTrade({
      datetime: new Date(2024, 1, 10),
      type: 'sell',
      quantity: 5,
      price: 110,
      proceeds: 550,
      commission: 0,
    });
    const sells = calculateCapitalGains({
      trades: [okBuy, badBuy, s1, s2],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    }).filter((r) => r.type === 'sell');
    assert.deepEqual(
      sells.map((r) => r.rateUnavailable),
      [false, true],
    );
    assert.deepEqual(
      sells.map((r) => r.costRateUnavailable),
      [false, true],
    );
  });

  void it('flags a lot whose commission rate was missing', () => {
    const buy = makeTrade({
      datetime: new Date(2023, 0, 1),
      quantity: 1,
      price: 100,
      commission: 5,
      commissionExchangeRate: 0,
      rateUnavailable: true,
    });
    const sell = makeTrade({
      datetime: new Date(2024, 0, 1),
      type: 'sell',
      quantity: 1,
      price: 100,
      proceeds: 100,
      commission: 0,
    });
    const res = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(res[0].rateUnavailable, true);
  });

  void it('reports gross proceeds and counts sell commission as cost', () => {
    const buy = makeTrade({ quantity: 10, price: 100, commission: 0 });
    const sell = makeTrade({
      datetime: new Date(2024, 8, 1),
      type: 'sell',
      quantity: 10,
      price: 120,
      proceeds: 1200,
      commission: 5,
      exchangeRate: 4,
      commissionExchangeRate: 4,
    });
    const [, r] = calculateCapitalGains({
      trades: [buy, sell],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(r.proceedsPln, 4800);
    assert.equal(r.sellCommissionPln, 20);
    assert.equal(r.costPln, 4000 + 20);
    // Same as the net-proceeds treatment: (4800 - 20) - 4000
    assert.equal(r.gainLossPln, 780);
    assert.ok(Math.abs(r.taxPln - 780 * 0.19) < 1e-9);
  });

  void it('IBI RSU sale: gross 3,125.00 proceeds, fees 4.17 in cost', () => {
    const parsed = parseIbiText({ text: RSU_TEXT });
    const rate = 4;
    const trades: EnrichedTrade[] = parsed.trades.map((t) => ({
      ...t,
      exchangeRate: rate,
      commissionExchangeRate: rate,
      rateUnavailable: false,
    }));
    const results = calculateCapitalGains({
      trades,
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: {
        year: 2024,
        from: new Date(2024, 0, 1),
        to: new Date(2024, 11, 31),
      },
    });
    const sellRes = results.find((r) => r.type === 'sell');
    assert.ok(sellRes);
    assert.ok(Math.abs(sellRes.proceedsPln - 3125 * rate) < 1e-9);
    assert.ok(Math.abs(sellRes.costPln - 4.17 * rate) < 1e-9);
    assert.ok(Math.abs(sellRes.gainLossPln - (3125 - 4.17) * rate) < 1e-9);
  });
});

void describe('carry-in snapshots (regressions)', () => {
  const ISIN = 'US0378331005';

  function plnTrade(overrides: Partial<EnrichedTrade>): EnrichedTrade {
    return makeTrade({
      isin: ISIN,
      currency: 'PLN',
      commission: 0,
      commissionCurrency: 'PLN',
      exchangeRate: 1,
      commissionExchangeRate: 1,
      ...overrides,
    });
  }

  function sell(quantity: number, datetime: Date): EnrichedTrade {
    return plnTrade({
      type: 'sell',
      quantity,
      price: 100,
      proceeds: quantity * 100,
      datetime,
    });
  }

  function carryIn(
    overrides: Partial<EnrichedCarryInPosition>,
  ): EnrichedCarryInPosition {
    return {
      symbol: 'AAPL',
      isin: ISIN,
      quantity: 10,
      year: 2023,
      costPln: 0,
      rateUnavailable: false,
      costMissing: true,
      ...overrides,
    };
  }

  void it('S1: undated unexplained shares precede the earliest imported buy', () => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        plnTrade({
          type: 'buy',
          quantity: 5,
          price: 40,
          datetime: new Date(2023, 2, 1),
        }),
        sell(5, new Date(2024, 2, 1)),
      ],
      corporateActions: [],
      carryInPositions: [carryIn({ quantity: 10, year: 2023 })],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.equal(result.length, 1);
    // FIFO consumes the 5 older carry-in shares, not the 40 PLN buy.
    assert.equal(result[0].costPln, 0);
    assert.equal(result[0].costBasisMissing, true);
    assert.ok(warnings.some((w) => w.kind === 'carry-in-overlap'));
  });

  void it('S2a: dated carry-in with an imported prior-year sell does not throw', () => {
    const result = calculateCapitalGains({
      trades: [sell(2, new Date(2023, 4, 1)), sell(8, new Date(2024, 4, 1))],
      corporateActions: [],
      carryInPositions: [
        carryIn({ quantity: 8, acquisitionDate: new Date(2021, 5, 1) }),
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].quantity, 8);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('S2b: undated carry-in with an imported prior-year sell does not throw', () => {
    const result = calculateCapitalGains({
      trades: [sell(2, new Date(2023, 4, 1)), sell(8, new Date(2024, 4, 1))],
      corporateActions: [],
      carryInPositions: [carryIn({ quantity: 8 })],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('S3: multi-year snapshots are not double counted', () => {
    const base = {
      corporateActions: [],
      carryInPositions: [
        carryIn({ quantity: 10, year: 2022 }),
        carryIn({ quantity: 15, year: 2023 }),
      ],
      taxPeriod: taxPeriod2024,
    };
    const buy = plnTrade({
      type: 'buy',
      quantity: 5,
      price: 40,
      datetime: new Date(2023, 5, 1),
    });
    // Holding is 15, not 10 + 5 + 15.
    const warnings: CarryInWarning[] = [];
    const short = calculateCapitalGains({
      ...base,
      trades: [buy, sell(20, new Date(2024, 2, 1))],
      onWarning: (w) => warnings.push(w),
    });
    const shortSell = short.find((r) => r.type === 'sell');
    assert.equal(shortSell?.costBasisMissing, true);
    assert.ok(warnings.some((w) => w.kind === 'shortfall-add-carry-in'));
    const result = calculateCapitalGains({
      ...base,
      trades: [buy, sell(15, new Date(2024, 2, 1))],
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].costPln, 200); // 10 x 0 (missing) + 5 x 40
    assert.equal(result.filter((r) => r.costBasisMissing).length, 1);
  });

  void it('S3b: warns and skips a snapshot below the imported holdings', () => {
    const warnings: CarryInWarning[] = [];
    calculateCapitalGains({
      trades: [
        plnTrade({
          type: 'buy',
          quantity: 20,
          price: 40,
          datetime: new Date(2023, 5, 1),
        }),
      ],
      corporateActions: [],
      carryInPositions: [carryIn({ quantity: 15, year: 2023 })],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.deepEqual(
      warnings.map((w) => w.kind),
      ['carry-in-inconsistent'],
    );
  });

  void it('S4: a split after the carry-in year is applied by the timeline', () => {
    const split: EnrichedCorporateAction = {
      type: 'stock-split',
      symbol: 'AAPL',
      isin: ISIN,
      datetime: new Date(2023, 5, 15),
      numerator: 2,
      denominator: 1,
      cashExchangeRate: 0,
      cashRateUnavailable: false,
    };
    const result = calculateCapitalGains({
      trades: [sell(20, new Date(2024, 2, 1))],
      corporateActions: [split],
      carryInPositions: [
        carryIn({
          quantity: 10,
          year: 2022,
          acquisitionDate: new Date(2021, 0, 10),
          costPln: 1000,
          costMissing: false,
        }),
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    assert.ok(Math.abs(result[0].costPln - 1000) < 1e-9);
  });

  void it('S7: carry-in without ISIN matches a cash merger keyed by ISIN', () => {
    const merger: EnrichedCorporateAction = {
      type: 'merger',
      symbol: 'AAPL',
      isin: ISIN,
      datetime: new Date(2024, 2, 1),
      numerator: 0,
      denominator: 0,
      conversionRatio: 0,
      cashPerShare: 50,
      cashCurrency: 'PLN',
      cashExchangeRate: 1,
      cashRateUnavailable: false,
    };
    const result = calculateCapitalGains({
      trades: [],
      corporateActions: [merger],
      carryInPositions: [carryIn({ isin: undefined, quantity: 10 })],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].proceedsPln, 500);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('D2: carry-in with an unavailable FX rate uses the rate flag, not cost-missing', () => {
    const result = calculateCapitalGains({
      trades: [sell(10, new Date(2024, 2, 1))],
      corporateActions: [],
      carryInPositions: [
        carryIn({
          acquisitionDate: new Date(2023, 4, 10),
          costMissing: false,
          rateUnavailable: true,
        }),
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result[0].rateUnavailable, true);
    assert.equal(result[0].costRateUnavailable, true);
    assert.equal(result[0].costBasisMissing, undefined);
  });
  void it('N1: an inconsistent later snapshot is reported', () => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [sell(10, new Date(2024, 2, 1))],
      corporateActions: [],
      carryInPositions: [
        carryIn({ quantity: 10, year: 2022 }),
        carryIn({ quantity: 5, year: 2023 }),
      ],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.equal(result.length, 1);
    assert.deepEqual(
      warnings.map((w) => w.kind),
      ['carry-in-inconsistent'],
    );
  });

  void it('N2: a sell before a dated carry-in is short by date, so it is reported', () => {
    // art. 24 ust. 10: the 2 shares sold in June 2023 predate the carry-in's
    // acquisition date (Sep 2023) and no imported buy covers them.
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        sell(2, new Date(2023, 5, 1)),
        plnTrade({
          type: 'buy',
          quantity: 8,
          price: 40,
          datetime: new Date(2023, 8, 15),
        }),
        sell(8, new Date(2024, 2, 1)),
      ],
      corporateActions: [],
      carryInPositions: [
        carryIn({ quantity: 8, acquisitionDate: new Date(2023, 8, 1) }),
      ],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].costBasisMissing, true);
    assert.deepEqual(
      warnings.map((w) => w.kind),
      ['carry-in-inconsistent', 'shortfall-add-carry-in'],
    );
  });

  // Imported: 8@30 (Mar 2023), sell 3 (Jun 2023); snapshot of 10 at the end of
  // 2023, so 5 shares are unexplained. Then sell 5 in 2024.
  const dateVsImports = (acquisitionDate?: Date) => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        plnTrade({
          type: 'buy',
          quantity: 8,
          price: 30,
          datetime: new Date(2023, 2, 1),
        }),
        sell(3, new Date(2023, 5, 1)),
        sell(5, new Date(2024, 2, 1)),
      ],
      corporateActions: [],
      carryInPositions: [
        carryIn({
          quantity: 10,
          costPln: 400,
          costMissing: false,
          acquisitionDate,
        }),
      ],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    return { result, warnings };
  };

  void it('N-dated: a dated carry-in is not sold by an earlier imported sell', () => {
    const { result, warnings } = dateVsImports(new Date(2023, 8, 1));
    assert.equal(result.length, 1);
    // By date the June sell took 3 of the 8 imported 30 PLN shares and the
    // 2024 sell takes the 5 left, before the 40 PLN carry-in shares.
    assert.equal(result[0].costPln, 150);
    assert.equal(result[0].costBasisMissing, undefined);
    assert.ok(!warnings.some((w) => w.kind === 'carry-in-inconsistent'));
  });

  void it('N-undated: an undated carry-in is still older than every import', () => {
    const { result } = dateVsImports(undefined);
    assert.equal(result.length, 1);
    // The June sell took 3 of the older 40 PLN shares: 2@40 + 3@30.
    assert.equal(result[0].costPln, 170);
  });

  void it('N-dated-before: a carry-in dated before the imports is unchanged', () => {
    const { result } = dateVsImports(new Date(2022, 0, 1));
    assert.equal(result[0].costPln, 170);
  });

  void it('N4: merger lots reach a target keyed by ISIN without targetIsin', () => {
    const merger: EnrichedCorporateAction = {
      type: 'merger',
      symbol: 'OLD',
      isin: 'US0000000001',
      targetSymbol: 'NEW',
      datetime: new Date(2024, 0, 10),
      numerator: 0,
      denominator: 0,
      conversionRatio: 1,
      cashExchangeRate: 1,
      cashRateUnavailable: false,
    };
    const result = calculateCapitalGains({
      trades: [
        plnTrade({
          symbol: 'OLD',
          isin: 'US0000000001',
          type: 'buy',
          quantity: 10,
          price: 40,
          datetime: new Date(2023, 2, 1),
        }),
        plnTrade({
          symbol: 'NEW',
          isin: 'US0000000002',
          type: 'sell',
          quantity: 10,
          price: 100,
          proceeds: 1000,
          datetime: new Date(2024, 2, 1),
        }),
      ],
      corporateActions: [merger],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    const sold = result.find((r) => r.symbol === 'NEW' && r.type === 'sell');
    assert.ok(sold);
    assert.equal(sold.costPln, 400);
  });

  void it('N5: a fully covered snapshot warns and seeds nothing', () => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        plnTrade({
          type: 'buy',
          quantity: 10,
          price: 40,
          datetime: new Date(2023, 2, 1),
        }),
        sell(10, new Date(2024, 2, 1)),
      ],
      corporateActions: [],
      carryInPositions: [carryIn({ quantity: 10 })],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.equal(result[0].costPln, 400);
    assert.equal(result[0].costBasisMissing, undefined);
    const overlap = warnings.find((w) => w.kind === 'carry-in-overlap');
    assert.ok(overlap?.kind === 'carry-in-overlap');
    assert.equal(overlap.coveredQuantity, 10);
  });

  void it('N6: a corporate-action ISIN does not split symbol-keyed trades', () => {
    const split: EnrichedCorporateAction = {
      type: 'stock-split',
      symbol: 'AAPL',
      isin: ISIN,
      datetime: new Date(2020, 0, 10),
      numerator: 2,
      denominator: 1,
      cashExchangeRate: 0,
      cashRateUnavailable: false,
    };
    const result = calculateCapitalGains({
      trades: [
        plnTrade({
          isin: undefined,
          type: 'sell',
          quantity: 10,
          price: 100,
          proceeds: 1000,
          datetime: new Date(2024, 2, 1),
        }),
      ],
      corporateActions: [split],
      carryInPositions: [carryIn({ isin: undefined, quantity: 10 })],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('N7: no cost pro-rated warning for a row that seeds nothing', () => {
    const warnings: CarryInWarning[] = [];
    calculateCapitalGains({
      trades: [
        plnTrade({
          type: 'buy',
          quantity: 5,
          price: 40,
          datetime: new Date(2023, 6, 1),
        }),
      ],
      corporateActions: [],
      carryInPositions: [
        carryIn({
          quantity: 5,
          acquisitionDate: new Date(2022, 0, 10),
          costPln: 500,
          costMissing: false,
        }),
        carryIn({
          quantity: 5,
          acquisitionDate: new Date(2023, 5, 10),
          costPln: 600,
          costMissing: false,
        }),
      ],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.deepEqual(
      warnings.map((w) => w.kind),
      ['carry-in-overlap'],
    );
  });

  function plnBuy(quantity: number, datetime: Date, price = 40): EnrichedTrade {
    return plnTrade({ type: 'buy', quantity, price, datetime });
  }

  const split2023: EnrichedCorporateAction = {
    type: 'stock-split',
    symbol: 'AAPL',
    isin: ISIN,
    datetime: new Date(2023, 3, 1),
    numerator: 2,
    denominator: 1,
    cashExchangeRate: 0,
    cashRateUnavailable: false,
  };

  void it('R1: shares sold before the snapshot do not displace a later imported buy', () => {
    const result = calculateCapitalGains({
      trades: [
        plnBuy(5, new Date(2023, 2, 1)),
        sell(8, new Date(2023, 5, 1)),
        sell(6, new Date(2024, 5, 15)),
      ],
      corporateActions: [],
      carryInPositions: [carryIn({ quantity: 10 })],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    // 5 carry-in shares (no cost) + 1 of the 40 PLN buy
    assert.equal(result[0].costPln, 40);
    assert.equal(result[0].costBasisMissing, true);
  });

  void it('R1k: the same with a known carry-in cost', () => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        plnBuy(5, new Date(2023, 2, 1)),
        sell(8, new Date(2023, 5, 1)),
        sell(6, new Date(2024, 5, 15)),
      ],
      corporateActions: [],
      carryInPositions: [
        carryIn({ quantity: 10, costPln: 100, costMissing: false }),
      ],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.equal(result.length, 1);
    // 5 carry-in shares at 10 PLN + 1 of the 40 PLN buy
    assert.ok(Math.abs(result[0].costPln - 90) < 1e-9);
    assert.equal(result[0].costBasisMissing, undefined);
    const overlap = warnings.find((w) => w.kind === 'carry-in-overlap');
    assert.ok(overlap?.kind === 'carry-in-overlap');
    assert.equal(overlap.coveredQuantity, 5);
    assert.ok(warnings.some((w) => w.kind === 'carry-in-cost-prorated'));
  });

  void it('R2: a dated row duplicating an imported buy is dropped, not the older row', () => {
    const result = calculateCapitalGains({
      trades: [
        plnBuy(5, new Date(2023, 2, 1)),
        sell(8, new Date(2023, 5, 1)),
        sell(10, new Date(2024, 5, 15)),
      ],
      corporateActions: [],
      carryInPositions: [
        carryIn({
          quantity: 5,
          acquisitionDate: new Date(2020, 0, 1),
          costPln: 50,
          costMissing: false,
        }),
        carryIn({
          quantity: 5,
          acquisitionDate: new Date(2023, 2, 1),
          costPln: 200,
          costMissing: false,
        }),
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    // 5 shares of row A (10 PLN each) + the 5 imported shares at 40 PLN
    assert.ok(Math.abs(result[0].costPln - 250) < 1e-9);
  });

  void it('R3: shares sold before a split are seeded in pre-split units', () => {
    for (const acquisitionDate of [undefined, new Date(2020, 0, 1)]) {
      const result = calculateCapitalGains({
        trades: [
          sell(2, new Date(2023, 2, 1)),
          sell(4, new Date(2023, 5, 1)),
          sell(6, new Date(2024, 5, 15)),
        ],
        corporateActions: [split2023],
        carryInPositions: [
          carryIn({
            quantity: 6,
            acquisitionDate,
            costPln: 600,
            costMissing: false,
          }),
        ],
        taxPeriod: taxPeriod2024,
      });
      const sells = result.filter((r) => r.type === 'sell');
      assert.equal(sells.length, 1);
      assert.ok(Math.abs(sells[0].costPln - 600) < 1e-9);
    }
  });

  void it('R4: two uncovered sells around an imported buy', () => {
    const result = calculateCapitalGains({
      trades: [
        sell(3, new Date(2023, 2, 1)),
        plnBuy(2, new Date(2023, 3, 1)),
        sell(5, new Date(2023, 5, 1)),
        sell(4, new Date(2024, 5, 15)),
      ],
      corporateActions: [],
      carryInPositions: [
        carryIn({ quantity: 4, costPln: 40, costMissing: false }),
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.length, 1);
    // 2 carry-in shares at 10 PLN + the 2 imported shares at 40 PLN
    assert.ok(Math.abs(result[0].costPln - 100) < 1e-9);
  });

  void it('R5b: a snapshot equal to the imported buy FIFO leaves is ignored', () => {
    const warnings: CarryInWarning[] = [];
    const result = calculateCapitalGains({
      trades: [
        plnBuy(5, new Date(2023, 2, 1)),
        sell(8, new Date(2023, 5, 1)),
        sell(5, new Date(2024, 5, 15)),
      ],
      corporateActions: [],
      carryInPositions: [carryIn({ quantity: 5 })],
      taxPeriod: taxPeriod2024,
      onWarning: (w) => warnings.push(w),
    });
    assert.equal(result.length, 1);
    assert.equal(result[0].costPln, 200);
    assert.equal(result[0].costBasisMissing, undefined);
    const overlap = warnings.find((w) => w.kind === 'carry-in-overlap');
    assert.ok(overlap?.kind === 'carry-in-overlap');
    assert.equal(overlap.coveredQuantity, 5);
  });
});

const yearPeriod = (year: number): TaxPeriod => ({
  year,
  from: new Date(year, 0, 1),
  to: new Date(year, 11, 31),
});

/** A PLN trade without commission; `unit` is the price per share. */
const plnRow = (
  type: 'buy' | 'sell',
  datetime: Date,
  unit: number,
  overrides: Partial<EnrichedTrade> = {},
): EnrichedTrade => {
  const quantity = overrides.quantity ?? 1;
  return makeTrade({
    symbol: 'OLD',
    type,
    datetime,
    quantity,
    price: unit,
    proceeds: type === 'sell' ? unit * quantity : 0,
    currency: 'PLN',
    commission: 0,
    commissionCurrency: 'PLN',
    exchangeRate: 1,
    commissionExchangeRate: 1,
    ...overrides,
  });
};

/** Run with every callback connected. */
function runGains(
  args: Partial<CalculateCapitalGainsArgs> & { trades: EnrichedTrade[] },
) {
  const notices: CalculationNotice[] = [];
  const income: FlatRateIncome[] = [];
  const results = calculateCapitalGains({
    corporateActions: [],
    carryInPositions: [],
    taxPeriod: yearPeriod(2026),
    onNotice: (notice) => notices.push(notice),
    onFlatRateIncome: (row) => income.push(row),
    ...args,
  });
  return {
    results,
    sells: results.filter((r) => r.type === 'sell'),
    notices,
    codes: notices.map((n) => n.code),
    income,
  };
}

/** What the service does under the settlement-date basis. */
const withTaxDate = (trade: EnrichedTrade): EnrichedTrade => {
  const { date, estimated } = resolveSettlementDate({ trade });
  return { ...trade, taxDate: date, taxDateEstimated: estimated };
};

void describe('calculateCapitalGains: year of a sale (art. 17 ust. 1ab pkt 1)', () => {
  // Bought for PLN 100; sold on 31 December 2026 for USD 1,000 at 4.00. A US
  // trade of that day settles on 4 January 2027.
  const buy = plnRow('buy', new Date(2026, 0, 5), 100);
  const sale = makeTrade({
    symbol: 'OLD',
    type: 'sell',
    datetime: new Date(2026, 11, 31, 15),
    quantity: 1,
    price: 1000,
    proceeds: 1000,
    commission: 0,
  });
  const settled = [buy, sale].map(withTaxDate);

  void it('counts a sale in the year it settles', () => {
    const y2026 = runGains({ trades: settled });
    assert.deepEqual(y2026.sells, []);
    assert.deepEqual(y2026.codes, [
      'settlement-estimated-year-end',
      'settles-next-year',
    ]);
    assert.deepEqual(y2026.notices[1].details, [
      {
        symbol: 'OLD',
        isin: undefined,
        date: sale.datetime,
        taxDate: new Date(2027, 0, 4),
        quantity: 1,
        amount: 1000,
        currency: 'USD',
        amountPln: 4000,
      },
    ]);

    const { sells } = runGains({
      trades: settled,
      taxPeriod: yearPeriod(2027),
      boundarySales: 'this-year',
    });
    assert.equal(sells.length, 1);
    assert.equal(sells[0].proceedsPln, 4000);
    assert.equal(sells[0].costPln, 100);
    assert.deepEqual(sells[0].taxDate, new Date(2027, 0, 4));
    assert.equal(sells[0].taxDateEstimated, true);
    assert.deepEqual(sells[0].datetime, sale.datetime);
  });

  void it('uses the execution year without a tax date', () => {
    const y2026 = runGains({ trades: [buy, sale] });
    assert.equal(y2026.sells[0].proceedsPln, 4000);
    assert.equal('taxDate' in y2026.sells[0], false);
    assert.deepEqual(y2026.codes, []);
    assert.deepEqual(
      runGains({ trades: [buy, sale], taxPeriod: yearPeriod(2027) }).results,
      [],
    );
  });

  void it('does not call a reported settlement date an estimate', () => {
    const { codes } = runGains({
      trades: [
        withTaxDate(buy),
        withTaxDate({ ...sale, settlementDate: new Date(2027, 0, 4) }),
      ],
    });
    assert.deepEqual(codes, ['settles-next-year']);
  });

  const boundary = (
    boundarySales: CalculateCapitalGainsArgs['boundarySales'],
  ) =>
    runGains({
      // The second share is sold in March 2027, for PLN 500.
      trades: [
        ...settled,
        withTaxDate(plnRow('buy', new Date(2026, 1, 5), 300)),
        withTaxDate(plnRow('sell', new Date(2027, 2, 1), 500)),
      ],
      taxPeriod: yearPeriod(2027),
      boundarySales,
    });

  void it('undecided: counted, and the form stays a draft', () => {
    const { sells, notices } = boundary(undefined);
    assert.deepEqual(
      sells.map((r) => r.proceedsPln),
      [4000, 500],
    );
    const notice = notices.find((n) => n.code === 'boundary-sales-undecided');
    assert.equal(notice?.severity, 'draft');
    assert.equal(notice.count, 1);
    assert.deepEqual(notice.symbols, ['OLD']);
  });

  void it('this-year: counted, with an info notice', () => {
    const { sells, notices } = boundary('this-year');
    assert.equal(sells.length, 2);
    const notice = notices.find((n) => n.code === 'boundary-sales-counted');
    assert.equal(notice?.severity, 'info');
    assert.ok(notices.every((n) => n.severity === 'info'));
  });

  void it('previous-year: no result, but the lot is consumed', () => {
    const { sells, notices } = boundary('previous-year');
    assert.equal(sells.length, 1);
    // The share bought for 100 is gone, so the March sale costs 300.
    assert.equal(sells[0].costPln, 300);
    const notice = notices.find((n) => n.code === 'boundary-sales-excluded');
    assert.equal(notice?.severity, 'info');
    assert.equal(notice.details?.[0].amountPln, 4000);
  });
});

const mergerRow = (
  overrides: Partial<EnrichedCorporateAction> = {},
): EnrichedCorporateAction => ({
  type: 'merger',
  symbol: 'OLD',
  datetime: new Date(2026, 2, 1),
  numerator: 1,
  denominator: 1,
  targetSymbol: 'NEW',
  conversionRatio: 1,
  cashPerShare: 50,
  cashCurrency: 'PLN',
  newSharesValue: 1500,
  cashExchangeRate: 1,
  cashRateUnavailable: false,
  ...overrides,
});
const oldShares = plnRow('buy', new Date(2025, 0, 10), 100, { quantity: 10 });
const newSale = (year: number) =>
  plnRow('sell', new Date(year, 5, 1), 200, { symbol: 'NEW', quantity: 10 });
/** Ten shares cost 1,000; new shares worth 1,500 and 500 in cash. */
const merge = (
  overrides: Partial<EnrichedCorporateAction>,
  args: Partial<CalculateCapitalGainsArgs> = {},
) =>
  runGains({
    trades: [oldShares, newSale(2026)],
    corporateActions: [mergerRow(overrides)],
    ...args,
  });

const mergerCodes = (saleYear: number, year: number) =>
  merge(
    {},
    {
      trades: [oldShares, newSale(saleYear)],
      taxPeriod: yearPeriod(year),
    },
  ).codes;

const mergeForCash = (cashTotalProceeds: number) =>
  runGains({
    trades: [plnRow('buy', new Date(2025, 0, 10), 100, { quantity: 3 })],
    corporateActions: [
      mergerRow({
        mergerTreatment: 'neutral',
        cashPerShare: 1.666667,
        cashTotalProceeds,
      }),
    ],
  });

void describe('calculateCapitalGains: merger treatments', () => {
  void it('neutral: no sale, cash at a flat rate, cost kept (art. 24 ust. 8, ust. 5 pkt 6)', () => {
    const { sells, income, codes } = merge({ mergerTreatment: 'neutral' });
    assert.deepEqual(income, [
      {
        kind: 'merger-cash',
        symbol: 'OLD',
        isin: undefined,
        date: new Date(2026, 2, 1),
        currency: 'PLN',
        amount: 500,
        exchangeRate: 1,
        amountPln: 500,
        rateUnavailable: false,
      },
    ]);
    assert.deepEqual(
      sells.map((r) => [r.symbol, r.costPln]),
      [['NEW', 1000]],
    );
    assert.deepEqual(codes, []);
  });

  void it('taxable: gain and cash at a flat rate, value as new cost (art. 24 ust. 5 pkt 7a, 22 ust. 1ga)', () => {
    const { sells, income, codes } = merge({ mergerTreatment: 'taxable' });
    assert.deepEqual(
      income.map((r) => [r.kind, r.amountPln, r.currency]),
      [
        ['merger-cash', 500, 'PLN'],
        ['merger-gain', 500, 'PLN'],
      ],
    );
    assert.deepEqual(
      sells.map((r) => [r.symbol, r.costPln]),
      [['NEW', 1500]],
    );
    assert.deepEqual(codes, []);
  });

  void it('taxable below cost: no income and no loss', () => {
    const { sells, income } = merge({
      mergerTreatment: 'taxable',
      cashPerShare: 0,
      newSharesValue: 800,
    });
    assert.deepEqual(income, []);
    assert.deepEqual(
      sells.map((r) => r.costPln),
      [800],
    );
  });

  void it('taxable without a value: draft, also when the new shares are sold later', () => {
    const overrides = {
      mergerTreatment: 'taxable',
      newSharesValue: undefined,
    } as const;
    const { notices, income } = merge(overrides);
    assert.deepEqual(
      notices.map((n) => [n.code, n.severity, n.count]),
      [['merger-value-missing', 'draft', 1]],
    );
    assert.deepEqual(
      income.map((r) => r.kind),
      ['merger-cash'],
    );
    const later = merge(overrides, {
      trades: [oldShares, newSale(2027)],
      taxPeriod: yearPeriod(2027),
    });
    assert.deepEqual(later.codes, ['merger-value-missing']);
    assert.deepEqual(later.income, []);
  });

  void it('taxable without an NBP rate reports the income as incomplete', () => {
    // Shares only: the row has no cash, so nothing fetched a rate for it.
    const { income } = merge({
      mergerTreatment: 'taxable',
      cashPerShare: 0,
      cashExchangeRate: 0,
    });
    assert.deepEqual(
      income.map((r) => [r.kind, r.amountPln, r.rateUnavailable]),
      [['merger-gain', 0, true]],
    );
  });

  void it('unclassified: the cash stays a partial sale, as a draft', () => {
    const { sells, income, notices } = merge({});
    assert.deepEqual(income, []);
    assert.deepEqual(
      sells.map((r) => [r.symbol, r.proceedsPln, r.costPln]),
      [
        ['OLD', 500, 250],
        ['NEW', 2000, 750],
      ],
    );
    assert.deepEqual(
      notices.map((n) => [n.code, n.severity, n.count]),
      [['merger-unclassified', 'draft', 1]],
    );
  });

  void it('raises the draft only when the merger can change the year', () => {
    assert.deepEqual(mergerCodes(2027, 2025), []);
    assert.deepEqual(mergerCodes(2027, 2026), ['merger-unclassified']);
    assert.deepEqual(mergerCodes(2027, 2027), ['merger-unclassified']);
    // Sold in 2027, so nothing of it is left in 2028.
    assert.deepEqual(mergerCodes(2027, 2028), []);
  });

  void it('without a receiver for flat-rate income the treatment is not applied', () => {
    const { sells, codes } = merge(
      { mergerTreatment: 'neutral' },
      { onFlatRateIncome: undefined },
    );
    assert.deepEqual(
      sells.map((r) => [r.symbol, r.proceedsPln, r.costPln]),
      [
        ['OLD', 500, 250],
        ['NEW', 2000, 750],
      ],
    );
    assert.deepEqual(codes, ['merger-unclassified']);
  });

  void it('a cash-only buyout is an ordinary sale', () => {
    const { sells, income, codes } = merge({
      conversionRatio: 0,
      newSharesValue: undefined,
      targetSymbol: undefined,
    });
    assert.deepEqual(
      sells
        .filter((r) => r.symbol === 'OLD')
        .map((r) => [r.proceedsPln, r.costPln]),
      [[500, 1000]],
    );
    assert.deepEqual(income, []);
    assert.deepEqual(codes, []);
  });

  void it('keeps each old lot in FIFO order among the target shares', () => {
    const trades = [
      plnRow('buy', new Date(2026, 0, 2), 100),
      plnRow('buy', new Date(2026, 0, 5), 300),
      plnRow('sell', new Date(2026, 5, 1), 1200, { symbol: 'NEW' }),
    ];
    const corporateActions = [
      mergerRow({ cashPerShare: 0, mergerTreatment: 'neutral' }),
    ];
    const plain = runGains({ trades, corporateActions });
    assert.equal(plain.sells[0].costPln, 100);

    const withNewShare = runGains({
      trades: [
        ...trades,
        plnRow('buy', new Date(2026, 0, 3), 900, { symbol: 'NEW' }),
        plnRow('sell', new Date(2026, 5, 2), 1200, { symbol: 'NEW' }),
      ],
      corporateActions,
    });
    assert.deepEqual(
      withNewShare.sells.map((r) => r.costPln),
      [100, 900],
    );
  });

  void it('uses the cash total of the statement when it fits the rate', () => {
    const exact = mergeForCash(5.04);
    assert.ok(Math.abs(exact.income[0].amount - 5.04) < 1e-9);
    assert.deepEqual(exact.codes, []);

    // 3 x 1.666667 = 5.000001, more than 1% below 6.
    const off = mergeForCash(6);
    assert.ok(Math.abs(off.income[0].amount - 5.000001) < 1e-9);
    assert.deepEqual(
      off.notices.map((n) => [n.code, n.severity, n.details?.[0].amount]),
      [['merger-cash-mismatch', 'info', 6]],
    );
  });
});

const snapshot = (acquisitionDate: Date): EnrichedCarryInPosition => ({
  symbol: 'OLD',
  quantity: 1,
  year: 2025,
  acquisitionDate,
  costBasisPln: 900,
  costPln: 900,
  costMissing: false,
  rateUnavailable: false,
});

// Bought on Friday 6 June 2025: settles on Tuesday 10 June.
const datedBuy = plnRow('buy', new Date(2025, 5, 6, 10), 100);
const carryInCodes = (acquired: Date, saleYear = 2026) =>
  runGains({
    trades: [datedBuy, plnRow('sell', new Date(saleYear, 2, 1), 1200)],
    carryInPositions: [snapshot(acquired)],
  }).codes;

void describe('calculateCapitalGains: dated carry-ins explained by imports', () => {
  void it('drafts a sale of the lot when no buy has the row date (art. 24 ust. 10)', () => {
    assert.deepEqual(carryInCodes(new Date(2024, 3, 1)), [
      'carry-in-date-conflict',
    ]);
  });

  void it('accepts the trade day and the settlement day', () => {
    assert.deepEqual(carryInCodes(new Date(2025, 5, 6)), []);
    assert.deepEqual(carryInCodes(new Date(2025, 5, 10)), []);
  });

  void it('stays silent until the lot is sold', () => {
    assert.deepEqual(carryInCodes(new Date(2024, 3, 1), 2027), []);
  });
});
