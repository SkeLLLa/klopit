import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { ibkrDefinition } from '../src/core/parsers/ibkr/index.js';
import { countDividends, sumMergerIncome } from '../src/core/tax/aggregates.js';
import {
  calculateTaxes,
  countSkippedIncomeRows,
  type CalculateTaxesArgs,
} from '../src/core/tax/calculator.js';
import { buildSymbolCountryMaps } from '../src/core/tax/symbol-country.js';
import type {
  CalculationOptions,
  EnrichedCorporateAction,
  EnrichedCreditInterest,
  EnrichedOtherCost,
  EnrichedRawDividend,
  EnrichedTrade,
  EnrichedTransactionFee,
  EnrichedWithholdingTax,
  TaxPeriod,
} from '../src/core/types.js';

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
    commission: 0,
    commissionCurrency: 'USD',
    type: 'buy',
    exchangeRate: 4.0,
    commissionExchangeRate: 4.0,
    rateUnavailable: false,
    ...overrides,
  };
}

function makeDiv(overrides: Partial<EnrichedRawDividend>): EnrichedRawDividend {
  return {
    symbol: 'AAPL',
    currency: 'USD',
    date: new Date(2024, 1, 15),
    amount: 2.4,
    exchangeRate: 4.0,
    rateUnavailable: false,
    ...overrides,
  };
}

function makeCreditInterest(
  overrides: Partial<EnrichedCreditInterest>,
): EnrichedCreditInterest {
  return {
    currency: 'USD',
    date: new Date(2024, 3, 5),
    amount: 12,
    description: 'USD Credit Interest for Mar-2024',
    exchangeRate: 4.0,
    rateUnavailable: false,
    ...overrides,
  };
}

function makeTax(
  overrides: Partial<EnrichedWithholdingTax>,
): EnrichedWithholdingTax {
  return {
    symbol: 'AAPL',
    currency: 'USD',
    date: new Date(2024, 1, 15),
    amount: -0.36,
    exchangeRate: 4.0,
    rateUnavailable: false,
    ...overrides,
  };
}

void describe('calculateTaxes', () => {
  void it('returns all zeros for empty inputs', () => {
    const result = calculateTaxes({
      trades: [],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    assert.deepEqual(result.trades, []);
    assert.deepEqual(result.dividends, []);
    assert.deepEqual(result.creditInterests, []);
    assert.equal(result.summary.totalProceedsPln, 0);
    assert.equal(result.summary.totalCostPln, 0);
    assert.equal(result.summary.totalDividendsPln, 0);
    assert.equal(result.summary.totalCreditInterestPln, 0);
    assert.equal(result.pit38[51], 0);
    assert.deepEqual(result.pitZg, []);
  });

  void it('handles full pipeline with trades and dividends', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 15),
      quantity: 100,
      price: 150,
      type: 'buy',
    });
    const sell = makeTrade({
      datetime: new Date(2024, 6, 15),
      quantity: 100,
      price: 180,
      proceeds: 18000,
      type: 'sell',
    });
    const div = makeDiv({ amount: 50 });
    const tax = makeTax({ amount: -7.5 });

    const result = calculateTaxes({
      trades: [buy, sell],
      dividends: [div],
      creditInterests: [],
      withholdingTaxes: [tax],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      showDividendsInPitZg: true,
      symbolCountryMap: new Map([['AAPL', 'US']]),
    });

    // Trades
    assert.equal(result.trades.length, 2);
    assert.equal(result.trades.filter((t) => t.type === 'sell').length, 1);

    // Dividends
    assert.equal(result.dividends.length, 1);
    assert.ok(result.dividends[0].amountPln > 0);

    // Summary — only sell contributes
    assert.ok(result.summary.totalProceedsPln > 0);
    assert.ok(result.summary.totalCostPln > 0);
    assert.ok(result.summary.totalDividendsPln > 0);

    // Post-LCF fields (no prior losses → same as pre-LCF)
    const capitalGainPln = result.summary.capitalGainPln;
    assert.equal(
      result.summary.capitalGainAfterLcfPln,
      Math.max(capitalGainPln, 0),
    );
    assert.ok(
      Math.abs(
        result.summary.capitalGainTaxPostLcfPln -
          result.summary.capitalGainAfterLcfPln * 0.19,
      ) < 0.0001,
    );

    // Per-row fields exist
    const sellResult = result.trades.find((t) => t.type === 'sell');
    assert.ok(sellResult);
    assert.ok(sellResult.taxPln >= 0);
    assert.ok(result.dividends[0].creditCapRate > 0);

    // PIT-38 total tax > 0
    assert.ok(result.pit38[51] > 0);
    assert.equal(result.pit38[51], result.pit38[35] + result.pit38[49]);
    assert.equal(result.pitZg.length, 1);
    assert.equal(result.pitZg[0]?.countryNamePl, 'Stany Zjednoczone');
    assert.ok((result.pitZg[0]?.proceedsPln ?? 0) > 0);
    assert.ok((result.pitZg[0]?.dividendIncomePln ?? 0) > 0);
  });

  void it('handles trades only (no dividends)', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 15),
      quantity: 50,
      price: 100,
      type: 'buy',
    });
    const sell = makeTrade({
      datetime: new Date(2024, 6, 15),
      quantity: 50,
      price: 120,
      proceeds: 6000,
      type: 'sell',
    });

    const result = calculateTaxes({
      trades: [buy, sell],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    assert.ok(result.summary.totalProceedsPln > 0);
    assert.equal(result.summary.totalDividendsPln, 0);
    assert.equal(result.pit38[47], 0);
    assert.equal(result.pit38[49], 0);
    assert.equal(result.pit38[51], result.pit38[35]);

    // Post-LCF fields (no prior losses)
    const capitalGainPln = result.summary.capitalGainPln;
    assert.equal(
      result.summary.capitalGainAfterLcfPln,
      Math.max(capitalGainPln, 0),
    );
    assert.ok(
      Math.abs(
        result.summary.capitalGainTaxPostLcfPln -
          result.summary.capitalGainAfterLcfPln * 0.19,
      ) < 0.0001,
    );
    assert.equal(result.pitZg.length, 1);
    assert.ok((result.pitZg[0]?.proceedsPln ?? 0) > 0);
  });

  void it('generates PIT/ZG for sell trades by default', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 15),
      quantity: 50,
      price: 100,
      type: 'buy',
    });
    const sell = makeTrade({
      datetime: new Date(2024, 6, 15),
      quantity: 50,
      price: 120,
      proceeds: 6000,
      type: 'sell',
    });

    const result = calculateTaxes({
      trades: [buy, sell],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    assert.equal(result.pitZg.length, 1);
    assert.ok((result.pitZg[0]?.proceedsPln ?? 0) > 0);
  });

  void it('keeps dividend-only PIT/ZG empty by default', () => {
    const div = makeDiv({ amount: 100 });
    const tax = makeTax({ amount: -15 });

    const result = calculateTaxes({
      trades: [],
      dividends: [div],
      creditInterests: [],
      withholdingTaxes: [tax],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    assert.equal(result.summary.totalProceedsPln, 0);
    assert.equal(result.summary.totalCostPln, 0);
    assert.equal(result.pit38[35], 0);
    assert.ok(result.summary.totalDividendsPln > 0);
    assert.equal(result.pit38[51], result.pit38[49]);
    assert.equal(result.pitZg.length, 0);
  });

  void it('includes dividends in PIT/ZG when enabled in settings', () => {
    const taxedDiv = makeDiv({ symbol: 'AAPL', amount: 100 });
    const taxedWht = makeTax({ symbol: 'AAPL', amount: -15 });
    const untaxedDiv = makeDiv({
      symbol: 'MSFT',
      amount: 50,
      date: new Date(2024, 2, 1),
    });

    const result = calculateTaxes({
      trades: [],
      dividends: [taxedDiv, untaxedDiv],
      creditInterests: [],
      withholdingTaxes: [taxedWht],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      symbolCountryMap: new Map([
        ['AAPL', 'US'],
        ['MSFT', 'US'],
      ]),
      showDividendsInPitZg: true,
    });

    assert.equal(result.pitZg.length, 1);
    assert.equal(result.pitZg[0]?.country, 'US');
    assert.equal(result.pitZg[0]?.countryNamePl, 'Stany Zjednoczone');
    assert.ok((result.pitZg[0]?.dividendIncomePln ?? 0) > 0);
    assert.ok((result.pitZg[0]?.dividendForeignTaxPln ?? 0) > 0);
  });

  void it('aggregates only sell trades into summary', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 15),
      quantity: 100,
      price: 100,
      type: 'buy',
    });

    const result = calculateTaxes({
      trades: [buy],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    // Only buy, no sell — summary should be zero
    assert.equal(result.summary.totalProceedsPln, 0);
    assert.equal(result.summary.totalCostPln, 0);
    assert.equal(result.summary.capitalGainPln, 0);
  });

  void it('caps withholding per-dividend, not in aggregate', () => {
    // Dividend 1: 25 USD at rate 4.0 = 100 PLN, 30% foreign tax = 7.5 USD = 30 PLN
    // Dividend 2: 25 USD at rate 4.0 = 100 PLN, 0% foreign tax = 0 PLN
    const div1 = makeDiv({
      symbol: 'HIGH',
      amount: 25,
      date: new Date(2024, 2, 15),
    });
    const tax1 = makeTax({
      symbol: 'HIGH',
      amount: -7.5, // 30%
      date: new Date(2024, 2, 15),
    });
    const div2 = makeDiv({
      symbol: 'ZERO',
      amount: 25,
      date: new Date(2024, 3, 15),
    });
    // No withholding for div2

    const result = calculateTaxes({
      trades: [],
      dividends: [div1, div2],
      creditInterests: [],
      withholdingTaxes: [tax1],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      symbolCountryMap: new Map([
        ['HIGH', 'ZZ'],
        ['ZERO', 'ZZ'],
      ]),
    });

    // Raw withholding: 30 PLN total
    assert.ok(
      Math.abs(result.summary.totalWithholdingPln - 30) < 0.01,
      `totalWithholdingPln: ${String(result.summary.totalWithholdingPln)}`,
    );
    // Deductible: min(30, 19) + min(0, 19) = 19 PLN (capped per-dividend at 19%)
    assert.ok(
      Math.abs(result.summary.totalDeductibleWithholdingPln - 19) < 0.01,
      `totalDeductibleWithholdingPln: ${String(result.summary.totalDeductibleWithholdingPln)}`,
    );
    // Tax owed: 200 * 19% - 19 = 19 PLN (not 200 * 19% - 30 = 8 PLN)
    assert.ok(
      Math.abs(result.summary.dividendTaxOwedPln - 19) < 0.01,
      `dividendTaxOwedPln: ${String(result.summary.dividendTaxOwedPln)}`,
    );
    // PIT-38 poz49 should reflect the per-dividend cap
    assert.equal(result.pit38[49], 19);
  });

  void it('caps US dividend withholding at 15% treaty rate, not 19%', () => {
    // One US dividend, 100 PLN gross, 19 PLN withheld (broker over-withholds
    // vs. the 15% treaty rate — e.g. IB rounding or missing W-8BEN).
    // Domestic-only 19% cap would deduct 19 PLN → net Polish tax = 0.
    // Treaty cap (15% × 100 = 15) limits deduction to 15 PLN → net Polish tax = 4.
    const div = makeDiv({
      symbol: 'AAPL',
      amount: 25, // 25 USD × 4.0 = 100 PLN
      date: new Date(2024, 2, 15),
    });
    const tax = makeTax({
      symbol: 'AAPL',
      amount: -4.75, // 4.75 USD × 4.0 = 19 PLN
      date: new Date(2024, 2, 15),
    });

    const result = calculateTaxes({
      trades: [],
      dividends: [div],
      creditInterests: [],
      withholdingTaxes: [tax],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      symbolCountryMap: new Map([['AAPL', 'US']]),
    });

    assert.ok(
      Math.abs(result.summary.totalWithholdingPln - 19) < 0.01,
      `totalWithholdingPln: ${String(result.summary.totalWithholdingPln)}`,
    );
    // Treaty cap: min(19, 100 * 0.15) = 15
    assert.ok(
      Math.abs(result.summary.totalDeductibleWithholdingPln - 15) < 0.01,
      `totalDeductibleWithholdingPln: ${String(result.summary.totalDeductibleWithholdingPln)}`,
    );
    // Tax owed: 100 * 19% − 15 = 4 PLN
    assert.ok(
      Math.abs(result.summary.dividendTaxOwedPln - 4) < 0.01,
      `dividendTaxOwedPln: ${String(result.summary.dividendTaxOwedPln)}`,
    );
  });

  void it('accounts for merger cash-per-share in capital gains', () => {
    // Buy 100 shares at $150 each, rate 4.0 → cost = 100 * 150 * 4.0 = 60000 PLN
    const buy = makeTrade({
      symbol: 'OLD',
      isin: 'US0000000001',
      datetime: new Date(2024, 0, 15),
      quantity: 100,
      price: 150,
      type: 'buy',
    });

    // Merger: OLD → NEW at 0.5 ratio + $10 cash per share, rate 4.0
    // New shares FMV = $7500 (50 new shares at $150 each)
    const merger: EnrichedCorporateAction = {
      type: 'merger',
      symbol: 'OLD',
      isin: 'US0000000001',
      datetime: new Date(2024, 6, 1),
      numerator: 1,
      denominator: 1,
      targetSymbol: 'NEW',
      targetIsin: 'US0000000002',
      conversionRatio: 0.5,
      cashPerShare: 10,
      cashCurrency: 'USD',
      cashExchangeRate: 4.0,
      cashRateUnavailable: false,
      newSharesValue: 7500,
    };

    const result = calculateTaxes({
      trades: [buy],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [merger],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    // Cash proceeds = 100 * $10 = $1000, PLN = $1000 * 4.0 = 4000 PLN
    // Total consideration = $1000 + $7500 = $8500
    // Cash fraction = 1000 / 8500 ≈ 0.11765
    // Cost allocated to cash = 60000 * 0.11765 ≈ 7058.82 PLN
    // Gain from cash = 4000 - 7058.82 ≈ -3058.82 PLN (loss because bought at $150, consideration ~$85)
    const syntheticSell = result.trades.find(
      (t) => t.type === 'sell' && t.symbol === 'OLD',
    );
    assert.ok(syntheticSell, 'should have synthetic sell for cash proceeds');
    assert.equal(syntheticSell.source, 'corporate-action');
    assert.ok(
      Math.abs(syntheticSell.proceedsPln - 4000) < 0.01,
      `proceedsPln: ${String(syntheticSell.proceedsPln)}`,
    );
    // Cash cost = 60000 * (1000 / 8500) ≈ 7058.82
    const expectedCashCost = 60000 * (1000 / 8500);
    assert.ok(
      Math.abs(syntheticSell.costPln - expectedCashCost) < 0.01,
      `costPln: ${String(syntheticSell.costPln)} vs expected ${String(expectedCashCost)}`,
    );
    assert.equal(syntheticSell.rateUnavailable, false);

    // Summary should include the cash proceeds
    assert.ok(
      Math.abs(result.summary.totalProceedsPln - 4000) < 0.01,
      `totalProceedsPln should include merger cash: ${String(result.summary.totalProceedsPln)}`,
    );
  });

  void it('tags results with country from symbolCountryMap', () => {
    const buy = makeTrade({
      symbol: 'AAPL',
      isin: 'US0378331005',
      datetime: new Date(2024, 0, 15),
      quantity: 100,
      price: 150,
      type: 'buy',
    });
    const sell = makeTrade({
      symbol: 'AAPL',
      isin: 'US0378331005',
      datetime: new Date(2024, 6, 15),
      quantity: 100,
      price: 180,
      proceeds: 18000,
      type: 'sell',
    });
    const div = makeDiv({ symbol: 'AAPL', amount: 50 });
    const tax = makeTax({ symbol: 'AAPL', amount: -7.5 });

    const symbolCountryMap = new Map([['AAPL', 'US']]);

    const result = calculateTaxes({
      trades: [buy, sell],
      dividends: [div],
      creditInterests: [],
      withholdingTaxes: [tax],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      symbolCountryMap,
    });

    // All results tagged with US
    for (const t of result.trades) {
      assert.equal(t.country, 'US');
    }
    for (const d of result.dividends) {
      assert.equal(d.country, 'US');
    }

    // PIT/ZG has one entry for US from the sell trade.
    assert.equal(result.pitZg.length, 1);
    assert.equal(result.pitZg[0].country, 'US');
    assert.equal(result.pitZg[0].countryNamePl, 'Stany Zjednoczone');
    assert.ok((result.pitZg[0].proceedsPln ?? 0) > 0);
  });

  void it('defaults country to XX when symbolCountryMap not provided', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 15),
      quantity: 50,
      price: 100,
      type: 'buy',
    });
    const sell = makeTrade({
      datetime: new Date(2024, 6, 15),
      quantity: 50,
      price: 120,
      proceeds: 6000,
      type: 'sell',
    });

    const result = calculateTaxes({
      trades: [buy, sell],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    for (const t of result.trades) {
      assert.equal(t.country, 'XX');
    }
    assert.equal(result.pitZg.length, 1);
    assert.equal(result.pitZg[0]?.country, 'XX');
    assert.equal(result.pitZg[0]?.countryNamePl, 'Nieznany kraj');
  });

  void it('includes prior year loss in PIT-38 calculation', () => {
    const buy = makeTrade({
      datetime: new Date(2024, 0, 15),
      quantity: 100,
      price: 100,
      type: 'buy',
    });
    const sell = makeTrade({
      datetime: new Date(2024, 6, 15),
      quantity: 100,
      price: 200,
      proceeds: 20000,
      type: 'sell',
    });

    const withLoss = calculateTaxes({
      trades: [buy, sell],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      priorLosses: [{ year: 2023, totalLossPln: 10000, alreadyDeductedPln: 0 }],
      taxPeriod: taxPeriod2024,
    });

    const withoutLoss = calculateTaxes({
      trades: [buy, sell],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    // Same summary, different PIT-38
    assert.equal(
      withLoss.summary.totalProceedsPln,
      withoutLoss.summary.totalProceedsPln,
    );
    assert.ok(withLoss.pit38[35] < withoutLoss.pit38[35]);

    // Post-LCF tax should be lower when prior losses are present
    assert.ok(
      withLoss.summary.capitalGainTaxPostLcfPln <
        withoutLoss.summary.capitalGainTaxPostLcfPln,
    );
  });

  void it('adds credit interest into summary and PIT-38 section G', () => {
    const interest = makeCreditInterest({ amount: 10, exchangeRate: 4.2 });

    const result = calculateTaxes({
      trades: [],
      dividends: [],
      creditInterests: [interest],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });

    assert.equal(result.creditInterests.length, 1);
    assert.equal(result.summary.totalDividendsPln, 0);
    assert.equal(result.summary.totalCreditInterestPln, 42);
    assert.equal(result.summary.totalCreditInterestForeignTaxPln, 0);
    assert.equal(result.pit38[47], 7.98);
    assert.equal(result.pit38[48], 0);
    assert.equal(result.pit38[49], 7.98);
    assert.equal(result.pit38[51], 7.98);
  });
});

// D-1 rate per posting date: 4.00 on 02-15, 4.10 on 03-20.
const rateOn = (date: Date) => (date.getMonth() === 1 ? 4.0 : 4.1);

void describe('calculateTaxes — IBKR dividend reversal fixture', () => {
  void it('nets reversed dividends and refunded WHT end to end', () => {
    const text = readFileSync(
      join(import.meta.dirname, 'fixtures', 'ib', 'dividend-reversal.csv'),
      'utf-8',
    );
    const parser = ibkrDefinition.createParser();
    for (const line of text.split('\n')) {
      parser.feed({ line });
    }
    const parsed = parser.finish();

    const result = calculateTaxes({
      trades: [],
      dividends: parsed.dividends.map((d) => ({
        ...d,
        exchangeRate: 4.0,
        rateUnavailable: false,
      })),
      withholdingTaxes: parsed.withholdingTaxes.map((w) => ({
        ...w,
        exchangeRate: 4.0,
        rateUnavailable: false,
      })),
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      symbolCountryMap: new Map([['AAPL', 'US']]),
    });

    assert.equal(result.dividends.length, 1);
    assert.equal(result.pit38[47], 76); // 400 * 0.19
    // Net WHT is 15 USD x 4.0 = 60 PLN (not 45 x 4.0 per row).
    assert.equal(result.pit38[48], 60);
  });

  void it('pairs a cross-date reversal and re-post (plan 13, D2)', () => {
    const text = readFileSync(
      join(
        import.meta.dirname,
        'fixtures',
        'ib',
        'dividend-cross-date-reversal.csv',
      ),
      'utf-8',
    );
    const parser = ibkrDefinition.createParser();
    for (const line of text.split('\n')) {
      parser.feed({ line });
    }
    const parsed = parser.finish();
    assert.deepEqual(
      parsed.dividends.map((x) => x.amount),
      [100, -100, 90],
    );
    assert.deepEqual(
      parsed.withholdingTaxes.map((w) => w.amount),
      [-15, 15, -13.5],
    );
    const result = calculateTaxes({
      trades: [],
      dividends: parsed.dividends.map((x) => ({
        ...x,
        exchangeRate: rateOn(x.date),
        rateUnavailable: false,
      })),
      withholdingTaxes: parsed.withholdingTaxes.map((w) => ({
        ...w,
        exchangeRate: rateOn(w.date),
        rateUnavailable: false,
      })),
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      symbolCountryMap: new Map([['AAPL', 'US']]),
    });

    assert.equal(result.pit38[47], 70.11);
    assert.equal(result.pit38[48], 55.35);
    assert.equal(result.pit38[49], 15);
  });

  void it('loss deduction breakdown equals PIT-38 poz. 30 (grosz rounding)', () => {
    const r = calculateTaxes({
      trades: [
        makeTrade({
          datetime: new Date(2024, 0, 10),
          type: 'buy',
          quantity: 1,
          price: 99.996,
          exchangeRate: 1,
          commissionExchangeRate: 1,
        }),
        makeTrade({
          datetime: new Date(2024, 5, 10),
          type: 'sell',
          quantity: 1,
          price: 200.004,
          proceeds: 200.004,
          exchangeRate: 1,
          commissionExchangeRate: 1,
        }),
      ],
      dividends: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      priorLosses: [{ year: 2023, totalLossPln: 1000, alreadyDeductedPln: 0 }],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(r.pit38[28], 100);
    assert.equal(r.pit38[30], 100);
    assert.equal(r.lossDeduction.deductedPln, r.pit38[30]);
    const perYearSum = r.lossDeduction.perYear.reduce(
      (s, e) => s + e.deductedPln,
      0,
    );
    assert.equal(perYearSum, r.pit38[30]);
  });

  void it('poz. 30 is grosz-exact and never exceeds 50% of the loss', () => {
    const r = calculateTaxes({
      trades: [
        makeTrade({
          datetime: new Date(2024, 0, 10),
          type: 'buy',
          quantity: 1,
          price: 100,
          exchangeRate: 1,
          commissionExchangeRate: 1,
        }),
        makeTrade({
          datetime: new Date(2024, 5, 10),
          type: 'sell',
          quantity: 1,
          price: 1100,
          proceeds: 1100,
          exchangeRate: 1,
          commissionExchangeRate: 1,
        }),
      ],
      dividends: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      priorLosses: [
        { year: 2023, totalLossPln: 100.01, alreadyDeductedPln: 0 },
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(r.pit38[30], 50);
    assert.ok(r.pit38[30] <= 100.01 * 0.5);
    assert.equal(r.pit38[31], 950);
  });
});

void describe('calculateTaxes — missingRateCount', () => {
  void it('summary.missingRateCount counts cost-side gaps', () => {
    const buy = makeTrade({
      datetime: new Date(2023, 5, 1),
      quantity: 10,
      price: 100,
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
    });
    const result = calculateTaxes({
      trades: [buy, sell],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.summary.missingRateCount, 1);
  });

  void it('missingRateCount is 0 for fully-rated data', () => {
    const buy = makeTrade({ datetime: new Date(2023, 5, 1), quantity: 10 });
    const sell = makeTrade({
      datetime: new Date(2024, 5, 1),
      type: 'sell',
      quantity: 10,
      price: 120,
      proceeds: 1200,
    });
    const result = calculateTaxes({
      trades: [buy, sell],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.summary.missingRateCount, 0);
  });
});

void describe('calculateTaxes — inconsistentCarryInCount', () => {
  void it('counts carry-in snapshots that contradict the imported history', () => {
    const base = {
      symbol: 'AAPL',
      costPln: 0,
      rateUnavailable: false,
      costMissing: true,
    };
    const result = calculateTaxes({
      trades: [
        makeTrade({
          datetime: new Date(2024, 2, 1),
          type: 'sell',
          quantity: 10,
          price: 120,
          proceeds: 1200,
        }),
      ],
      dividends: [],
      creditInterests: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [
        { ...base, quantity: 10, year: 2022 },
        { ...base, quantity: 5, year: 2023 },
      ],
      taxPeriod: taxPeriod2024,
    });
    assert.equal(result.summary.inconsistentCarryInCount, 1);
    assert.equal(result.summary.missingCostCount, 1);
  });
});

void describe('ADR country scope', () => {
  void it('attributes the TSM dividend to TW but its gains to US', () => {
    const maps = buildSymbolCountryMaps({
      trades: [{ symbol: 'TSM', isin: 'US8740391003' }],
      dividends: [{ symbol: 'TSM', isin: 'US8740391003', adrCountry: 'TW' }],
    });
    const result = calculateTaxes({
      trades: [
        makeTrade({
          symbol: 'TSM',
          datetime: new Date(2024, 0, 15),
          quantity: 10,
          price: 100,
          type: 'buy',
        }),
        makeTrade({
          symbol: 'TSM',
          datetime: new Date(2024, 6, 15),
          quantity: 10,
          price: 120,
          proceeds: 1200,
          type: 'sell',
        }),
      ],
      dividends: [makeDiv({ symbol: 'TSM', isAdr: true, amount: 10 })],
      creditInterests: [],
      withholdingTaxes: [makeTax({ symbol: 'TSM', amount: -1 })],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2024,
      showDividendsInPitZg: true,
      symbolCountryMap: maps.gains,
      dividendSymbolCountryMap: maps.dividends,
    });

    assert.equal(result.dividends[0].country, 'TW');
    assert.equal(result.dividends[0].creditCapRate, 0.1);
    assert.equal(
      result.dividends[0].warnings?.some((w) => w.kind === 'wht-lapse') ??
        false,
      false,
    );
    for (const trade of result.trades) assert.equal(trade.country, 'US');
    const zg = result.pitZg.find((row) => row.country === 'US');
    assert.ok((zg?.proceedsPln ?? 0) > 0);
    assert.equal(zg?.dividendIncomePln, undefined);
    assert.ok(
      (result.pitZg.find((row) => row.country === 'TW')?.dividendIncomePln ??
        0) > 0,
    );
  });
});

const tradeFor = (account: string | undefined, type: 'buy' | 'sell') =>
  makeTrade({
    account,
    type,
    symbol: type === 'buy' ? 'AAPL' : 'AAPL',
    ...(type === 'sell'
      ? { datetime: new Date(2024, 5, 1), proceeds: 100 }
      : {}),
  });
const calc = (trades: EnrichedTrade[]) =>
  calculateTaxes({
    trades,
    dividends: [],
    creditInterests: [],
    withholdingTaxes: [],
    corporateActions: [],
    carryInPositions: [],
    taxPeriod: taxPeriod2024,
  });

void describe('calculateTaxes — unassignedOverlapCount', () => {
  void it('counts unassigned instruments held by several accounts only', () => {
    const overlap = calc([
      tradeFor('ibkr:U1', 'buy'),
      tradeFor('schwab:default', 'buy'),
      tradeFor(undefined, 'sell'),
    ]);
    assert.equal(overlap.summary.unassignedOverlapCount, 1);

    const disjoint = calc([
      tradeFor('ibkr:U1', 'buy'),
      makeTrade({ account: 'schwab:default', symbol: 'MSFT' }),
      makeTrade({ symbol: 'NVDA' }),
    ]);
    assert.equal(disjoint.summary.unassignedOverlapCount, 0);
    assert.equal(disjoint.carryInWarnings.length, 1);
  });
});

const newSessionOptions: CalculationOptions = {
  tradeDateBasis: 'settlement',
  dividendCreditCap: 'treaty',
  shortBorrowFees: 'deduct',
  reduceAdrFeesFromDividends: false,
};

/** 2024 in PLN: every rate is 1 and nothing happens unless given. */
function calculate2024(args: Partial<CalculateTaxesArgs>) {
  const result = calculateTaxes({
    trades: [],
    dividends: [],
    withholdingTaxes: [],
    corporateActions: [],
    carryInPositions: [],
    taxPeriod: taxPeriod2024,
    symbolCountryMap: new Map([
      ['AAPL', 'US'],
      ['SAP', 'DE'],
      ['OLD', 'US'],
    ]),
    ...args,
  });
  const notices = result.summary.notices ?? [];
  return {
    ...result,
    notices,
    codes: notices.map((n) => n.code),
    find: (code: string) => notices.find((n) => n.code === code),
  };
}

const plnTrade = (overrides: Partial<EnrichedTrade>): EnrichedTrade =>
  makeTrade({
    currency: 'PLN',
    commissionCurrency: 'PLN',
    exchangeRate: 1,
    commissionExchangeRate: 1,
    ...overrides,
  });

/** Bought for `cost` in January and sold for `proceeds` in June. */
const roundTrip = (args: {
  symbol?: string;
  cost: number;
  proceeds: number;
  foreignTax?: number;
}): EnrichedTrade[] => {
  const symbol = args.symbol ?? 'AAPL';
  return [
    plnTrade({
      symbol,
      datetime: new Date(2024, 0, 15),
      quantity: 10,
      price: args.cost / 10,
    }),
    plnTrade({
      symbol,
      datetime: new Date(2024, 5, 17),
      quantity: 10,
      proceeds: args.proceeds,
      type: 'sell',
      ...(args.foreignTax
        ? { foreignTax: args.foreignTax, foreignTaxExchangeRate: 1 }
        : {}),
    }),
  ];
};

const otherCost = (
  overrides: Partial<EnrichedOtherCost> = {},
): EnrichedOtherCost => ({
  kind: 'margin-interest',
  date: new Date(2024, 3, 2),
  currency: 'PLN',
  amount: 100,
  exchangeRate: 1,
  rateUnavailable: false,
  ...overrides,
});

void describe('other costs (art. 23 ust. 1 pkt 38b updof, KIS 716620)', () => {
  void it('join poz. 23 and reduce the income', () => {
    const trades = roundTrip({ cost: 500, proceeds: 1500 });
    const without = calculate2024({ trades });
    const result = calculate2024({ trades, otherCosts: [otherCost()] });
    assert.equal(without.pit38[23], 500);
    assert.equal(result.pit38[23], 600);
    assert.equal(result.pit38[27], 600);
    assert.equal(result.pit38[28], 900);
    assert.equal(result.pit38[35], 171);
    assert.equal(result.summary.totalCostPln, 600);
    assert.equal(result.summary.capitalGainPln, 900);
    assert.deepEqual(result.codes, []);
  });

  void it('come before the prior-year losses', () => {
    const result = calculate2024({
      trades: roundTrip({ cost: 500, proceeds: 1500 }),
      otherCosts: [otherCost({ amount: 400 })],
      priorLosses: [{ year: 2023, totalLossPln: 5000, alreadyDeductedPln: 0 }],
    });
    // Income 600, not 1,000, is there to deduct from.
    assert.equal(result.pit38[28], 600);
    assert.equal(result.pit38[30], 600);
    assert.equal(result.lossDeduction.deductedPln, 600);
    assert.equal(result.summary.capitalGainAfterLcfPln, 0);
  });

  void it('can turn the year into a loss', () => {
    const { pit38 } = calculate2024({
      trades: roundTrip({ cost: 500, proceeds: 520 }),
      otherCosts: [otherCost()],
    });
    assert.deepEqual([pit38[28], pit38[29]], [0, 80]);
  });

  void it('are left out with a notice when nothing was sold', () => {
    const result = calculate2024({
      trades: [plnTrade({ datetime: new Date(2024, 0, 15) })],
      otherCosts: [otherCost({ rateUnavailable: true })],
    });
    assert.equal(result.pit38[23], 0);
    assert.equal(result.pit38[29], 0);
    assert.equal(result.summary.missingRateCount, 0);
    const notice = result.find('other-costs-without-sales');
    assert.deepEqual([notice?.severity, notice?.count], ['info', 1]);
  });

  void it('paid in an earlier year count in the year of the sale', () => {
    // 500 + 100 x 4.00, the rate of the payment date.
    const result = calculate2024({
      trades: roundTrip({ cost: 500, proceeds: 1500 }),
      otherCosts: [
        otherCost({ date: new Date(2023, 10, 30), exchangeRate: 4 }),
        otherCost({ date: new Date(2024, 11, 31), amount: 10 }),
      ],
    });
    assert.equal(result.pit38[23], 910);
    assert.deepEqual(result.codes, []);
  });

  void it('paid after the year are left out with a notice', () => {
    const result = calculate2024({
      trades: roundTrip({ cost: 500, proceeds: 1500 }),
      otherCosts: [
        otherCost({ date: new Date(2025, 0, 1), rateUnavailable: true }),
      ],
    });
    assert.equal(result.pit38[23], 500);
    assert.equal(result.summary.missingRateCount, 0);
    assert.deepEqual(
      result.notices.map((n) => [n.code, n.severity, n.details?.[0].amount]),
      [['other-costs-after-year', 'info', 100]],
    );
  });

  void it('without an NBP rate keep the form a draft', () => {
    const result = calculate2024({
      trades: roundTrip({ cost: 500, proceeds: 1500 }),
      otherCosts: [otherCost({ exchangeRate: 0, rateUnavailable: true })],
    });
    assert.equal(result.summary.missingRateCount, 1);
  });

  void it('do not raise the limit of the foreign tax credit', () => {
    // Half of the income is American, so half of the tax is the limit (art.
    // 30b ust. 5a): 19% x (2,000 - 1,000) / 2 = 95 of the 150 paid.
    const { pit38, pitZg } = calculate2024({
      trades: [
        ...roundTrip({ cost: 500, proceeds: 1500, foreignTax: 150 }),
        ...roundTrip({ symbol: 'SAP', cost: 500, proceeds: 1500 }),
      ],
      otherCosts: [otherCost({ amount: 1000 })],
    });
    assert.equal(pit38[33], 190);
    assert.equal(pit38[34], 95);
    assert.equal(pitZg.find((z) => z.required)?.creditableForeignTaxPln, 95);
  });
});

const merger = (
  overrides: Partial<EnrichedCorporateAction>,
): EnrichedCorporateAction => ({
  type: 'merger',
  symbol: 'OLD',
  datetime: new Date(2024, 6, 1),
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

// Ten shares with a cost of 1,000; new shares 1,500 and cash 500.
const runMerger = (
  action: Partial<EnrichedCorporateAction>,
  args: Partial<CalculateTaxesArgs> = {},
) =>
  calculate2024({
    trades: [
      plnTrade({
        symbol: 'OLD',
        datetime: new Date(2024, 0, 15),
        quantity: 10,
        price: 100,
      }),
    ],
    corporateActions: [merger(action)],
    ...args,
  });

const runMergers = (corporateActions: EnrichedCorporateAction[]) =>
  runMerger({}, { corporateActions });

const runTaxableMerger = (dividends: CalculateTaxesArgs['dividends'] = []) =>
  runMerger({ mergerTreatment: 'taxable' }, { dividends });

const runPolish = (withheld?: number) => {
  const date = new Date(2024, 5, 3);
  const row = { currency: 'PLN', date, exchangeRate: 1 };
  return calculate2024({
    dividends: [
      makeDiv({ ...row, symbol: 'PKO', amount: 1000 }),
      makeDiv({ ...row, symbol: 'AAPL', amount: 200 }),
    ],
    withholdingTaxes: withheld
      ? [makeTax({ ...row, symbol: 'PKO', amount: -withheld })]
      : [],
    symbolCountryMap: new Map([
      ['PKO', 'PL'],
      ['AAPL', 'US'],
    ]),
  });
};
const sectionG = ({ pit38 }: ReturnType<typeof runPolish>) =>
  ([46, 47, 48, 49, 51] as const).map((position) => pit38[position]);

// Art. 45 ust. 3 and 3b updof: only tax that the payer did not withhold is
// declared, in poz. 46. Poz. 47-49 are for income from abroad (art. 30a ust. 9).
void describe('dividends from Poland in section G', () => {
  void it('no tax withheld: 19% in poz. 46', () => {
    const result = runPolish();
    assert.deepEqual(sectionG(result), [190, 38, 0, 38, 228]);
    assert.deepEqual(result.codes, []);
  });

  void it('19% withheld: not declared', () => {
    const result = runPolish(190);
    assert.deepEqual(sectionG(result), [0, 38, 0, 38, 38]);
    assert.deepEqual(
      result.notices.map((n) => [n.code, n.severity, n.symbols]),
      [['polish-dividend-withheld', 'info', ['PKO']]],
    );
    assert.equal(
      result.pitZg.some((z) => z.country === 'PL'),
      false,
    );
  });

  void it('partly withheld: the rest in poz. 46, as a draft', () => {
    const result = runPolish(100);
    assert.deepEqual(sectionG(result), [90, 38, 0, 38, 128]);
    assert.deepEqual(
      result.notices.map((n) => [n.code, n.severity]),
      [['polish-dividend', 'draft']],
    );
  });
});

void describe('mergers in section G', () => {
  void it('neutral: only the cash is income (art. 24 ust. 5 pkt 6)', () => {
    const { pit38, summary, codes } = runMerger({ mergerTreatment: 'neutral' });
    assert.equal(pit38[22], 0);
    assert.equal(pit38[47], 95);
    assert.equal(summary.totalDividendsPln, 500);
    assert.deepEqual(codes, []);
  });

  void it('taxable: cash and gain, which losses do not reduce (pkt 7a)', () => {
    const { pit38 } = runMerger(
      { mergerTreatment: 'taxable' },
      {
        priorLosses: [
          { year: 2023, totalLossPln: 1000, alreadyDeductedPln: 0 },
        ],
      },
    );
    assert.equal(pit38[22], 0);
    assert.equal(pit38[30], 0);
    assert.equal(pit38[47], 190);
    assert.equal(pit38[51], 190);
  });

  void it('marks merger income, apart from a dividend paid that day', () => {
    // Cash 500 and gain 500, plus a dividend of 80 merged into one PLN row.
    const alone = runTaxableMerger();
    assert.equal(alone.summary.totalMergerIncomePln, 1000);
    assert.equal(sumMergerIncome({ rows: alone.dividends }), 1000);
    assert.equal(countDividends({ rows: alone.dividends }), 0);

    const paid = makeDiv({
      symbol: 'OLD',
      currency: 'PLN',
      date: new Date(2024, 6, 1),
      amount: 80,
      exchangeRate: 1,
    });
    const mixed = runTaxableMerger([paid]);
    assert.deepEqual(
      mixed.dividends.map((d) => [d.amountPln, d.mergerIncomePln]),
      [[1080, 1000]],
    );
    assert.equal(countDividends({ rows: mixed.dividends }), 1);

    const dividendOnly = calculate2024({ dividends: [paid] });
    assert.equal(dividendOnly.summary.totalMergerIncomePln, 0);
    assert.equal(dividendOnly.dividends[0].mergerIncomePln, undefined);
  });

  // Art. 24 ust. 8db pkt 1 updof: no neutral exchange for shares that came from
  // another merger.
  void it('neutral twice: warns and changes nothing', () => {
    const first = merger({
      mergerTreatment: 'neutral',
      datetime: new Date(2024, 2, 1),
      targetSymbol: 'MID',
      cashPerShare: 0,
    });
    const second = merger({
      mergerTreatment: 'neutral',
      symbol: 'MID',
      cashPerShare: 0,
    });
    const result = runMergers([first, second]);
    assert.equal(result.pit38[47], 0);
    const [notice] = result.notices;
    assert.deepEqual(result.codes, ['merger-neutral-repeated']);
    assert.deepEqual([notice.severity, notice.symbols], ['info', ['MID']]);
    assert.deepEqual(runMergers([first]).codes, []);
    // Taxable: 1,500 - 1,000 = 500, 19% = 95.
    const taxable = runMergers([
      first,
      { ...second, mergerTreatment: 'taxable' },
    ]);
    assert.equal(taxable.pit38[47], 95);
    assert.deepEqual(taxable.codes, []);
  });

  void it('Polish company: poz. 46, told apart from foreign mergers', () => {
    // Ten shares cost 10. New shares 1,500 and cash 500: income 1,990.
    const buy = { datetime: new Date(2024, 0, 15), quantity: 10 };
    const action = { mergerTreatment: 'taxable' } as const;
    const result = calculate2024({
      trades: [
        plnTrade({ ...buy, symbol: 'PKO', price: 1 }),
        plnTrade({ ...buy, symbol: 'OLD', price: 100 }),
      ],
      corporateActions: [
        merger({ ...action, symbol: 'PKO', targetSymbol: 'PEO' }),
        merger(action),
      ],
      symbolCountryMap: new Map([
        ['PKO', 'PL'],
        ['OLD', 'US'],
      ]),
    });
    // 19% of 1,990 = 378.10; the US merger: 19% of 1,000.
    assert.deepEqual([result.pit38[46], result.pit38[47]], [378, 190]);
    assert.equal(result.summary.totalMergerIncomePln, 2990);
    assert.equal(result.summary.domesticMergerIncomePln, 1990);
  });

  void it('unclassified: the cash is a sale and the form a draft', () => {
    const { pit38, find } = runMerger({});
    assert.deepEqual([pit38[22], pit38[23], pit38[47]], [500, 250, 0]);
    assert.equal(find('merger-unclassified')?.severity, 'draft');
  });

  void it('credits tax withheld on the cash once', () => {
    const { pit38, dividends } = runMerger(
      { mergerTreatment: 'neutral' },
      {
        withholdingTaxes: [
          makeTax({
            symbol: 'OLD',
            currency: 'PLN',
            date: new Date(2024, 6, 1),
            amount: -75,
            exchangeRate: 1,
          }),
        ],
      },
    );
    assert.equal(dividends.length, 1);
    assert.deepEqual([pit38[47], pit38[48], pit38[49]], [95, 75, 20]);
    assert.equal(pit38[34], 0);
  });

  void it('counts an unknown cost of the old shares as missing', () => {
    const { summary } = runMerger(
      { mergerTreatment: 'taxable' },
      {
        trades: [],
        carryInPositions: [
          {
            symbol: 'OLD',
            quantity: 10,
            year: 2023,
            costPln: 0,
            rateUnavailable: false,
            costMissing: true,
          },
        ],
      },
    );
    assert.equal(summary.missingCostCount, 1);
  });
});

const split = (
  numerator: number,
  denominator: number,
): EnrichedCorporateAction => ({
  type: 'stock-split',
  symbol: 'OLD',
  datetime: new Date(2024, 6, 1),
  numerator,
  denominator,
  cashExchangeRate: 0,
  cashRateUnavailable: false,
});

void describe('stock split with an unusable ratio', () => {
  const buy = plnTrade({
    symbol: 'OLD',
    datetime: new Date(2024, 0, 15),
    quantity: 10,
    price: 100,
  });

  void it('is not applied and makes a sale of the shares a draft', () => {
    for (const [numerator, denominator] of [
      [0, 1],
      [2, 0],
      [0, 0],
      [NaN, 1],
      [-2, 1],
    ]) {
      const run = (soldAt: Date) =>
        calculate2024({
          trades: [
            buy,
            plnTrade({
              symbol: 'OLD',
              datetime: soldAt,
              quantity: 5,
              proceeds: 800,
              type: 'sell',
            }),
          ],
          corporateActions: [split(numerator, denominator)],
        });
      // Half of the 10 shares: cost 500 of 1,000.
      const { pit38, find } = run(new Date(2024, 8, 2));
      assert.deepEqual([pit38[22], pit38[23]], [800, 500]);
      assert.equal(find('split-ratio-invalid')?.severity, 'draft');
      assert.equal(find('split-ratio-invalid')?.count, 1);
      // Sold before the split: the ratio does not matter.
      assert.deepEqual(run(new Date(2024, 2, 4)).codes, []);
    }
  });

  void it('makes cash of a later neutral merger a draft', () => {
    const { pit38, codes } = calculate2024({
      trades: [buy],
      corporateActions: [
        split(0, 1),
        merger({
          mergerTreatment: 'neutral',
          datetime: new Date(2024, 7, 1),
        }),
      ],
    });
    // 19% of 10 x 50.
    assert.equal(pit38[47], 95);
    assert.deepEqual(codes, ['split-ratio-invalid']);
  });

  void it('makes the cover of a short a draft', () => {
    const { pit38, codes } = calculate2024({
      trades: [
        plnTrade({
          symbol: 'OLD',
          datetime: new Date(2024, 2, 4),
          quantity: 10,
          proceeds: 1000,
          type: 'sell',
          positionEffect: 'open',
        }),
        plnTrade({
          symbol: 'OLD',
          datetime: new Date(2024, 8, 2),
          quantity: 10,
          price: 60,
          positionEffect: 'close',
        }),
      ],
      corporateActions: [split(0, 1)],
    });
    assert.deepEqual([pit38[22], pit38[23]], [1000, 600]);
    assert.deepEqual(codes, ['split-ratio-invalid']);
  });
});

const marchFee = (description: string): EnrichedTransactionFee => ({
  symbol: 'AAPL',
  currency: 'PLN',
  datetime: new Date(2024, 2, 20),
  amount: 100,
  description,
  exchangeRate: 1,
  rateUnavailable: false,
});

const creditOf = (dividendCreditCap: CalculationOptions['dividendCreditCap']) =>
  calculate2024({
    dividends: [makeDiv({ amount: 1000, exchangeRate: 1 })],
    withholdingTaxes: [makeTax({ amount: -300, exchangeRate: 1 })],
    options: { ...newSessionOptions, dividendCreditCap },
  }).pit38[48];

const taxAfterSale = (settlementDate?: Date) =>
  calculate2024({
    dividends: [
      makeDiv({ date: new Date(2024, 5, 3), amount: 100, exchangeRate: 1 }),
    ],
    // Friday 14 June 2024, two days before the sale could settle.
    trades: [
      makeTrade({
        datetime: new Date(2024, 5, 13),
        type: 'sell',
        quantity: 10,
        proceeds: 1000,
        exchangeRate: 1,
        settlementDate,
      }),
    ],
    withholdingTaxes: [
      makeTax({
        date: new Date(2024, 5, 14),
        amount: -10,
        exchangeRate: 1,
      }),
    ],
  });

void describe('options and notices', () => {
  void it('deducts borrow fees only with the option, and no other fee', () => {
    const short = [
      plnTrade({
        datetime: new Date(2024, 2, 4),
        quantity: 10,
        proceeds: 1000,
        type: 'sell',
        positionEffect: 'open',
      }),
      plnTrade({
        datetime: new Date(2024, 3, 8),
        quantity: 10,
        price: 60,
        positionEffect: 'close',
      }),
    ];
    const costOf = (
      shortBorrowFees: CalculationOptions['shortBorrowFees'],
      transactionFees: EnrichedTransactionFee[],
    ) =>
      calculate2024({
        trades: short,
        transactionFees,
        options: { ...newSessionOptions, shortBorrowFees },
      }).pit38[23];
    assert.equal(costOf('deduct', [marchFee('Borrow Fee')]), 700);
    assert.equal(costOf('exclude', [marchFee('Borrow Fee')]), 600);
    assert.equal(costOf('deduct', [marchFee('ADR Fee')]), 600);
  });

  void it('passes the credit cap to ordinary dividends (art. 30a ust. 9)', () => {
    assert.equal(creditOf('treaty'), 150);
    assert.equal(creditOf('domestic19'), 190);
  });

  void it('screens tax posted until the sale settles, estimated or not', () => {
    const estimated = taxAfterSale();
    assert.equal(estimated.find('sale-tax-suspected')?.severity, 'draft');
    assert.equal(estimated.pit38[48], 0);
    // Settled on the trade day: the tax came later, so it is dividend tax.
    const reported = taxAfterSale(new Date(2024, 5, 13));
    assert.equal(reported.find('sale-tax-suspected'), undefined);
    assert.equal(reported.pit38[48], 10);
  });

  void it('asks to check December only by settlement date', () => {
    const trades = [plnTrade({ datetime: new Date(2024, 0, 15) })];
    const code = 'check-previous-december';
    const has = (args: Partial<CalculateTaxesArgs>) =>
      calculate2024({ trades, options: newSessionOptions, ...args })
        .codes //
        .includes(code);
    assert.equal(has({}), true);
    const withTrade = (day: number) =>
      has({
        trades: [...trades, plnTrade({ datetime: new Date(2023, 11, day) })],
      });
    // Early December says nothing about the last days of the year.
    assert.equal(withTrade(1), true);
    // Settled on 3 January 2024.
    assert.equal(withTrade(29), false);
    assert.equal(
      has({ options: { ...newSessionOptions, tradeDateBasis: 'trade' } }),
      false,
    );
  });

  void it('counts skipped rows that may be income', () => {
    const row = { section: 'Trades', message: '', rowCount: 3 } as const;
    const count = (warning: object) =>
      countSkippedIncomeRows([
        { ...row, kind: 'known-unsupported', ...warning },
      ]);
    assert.equal(count({ kind: 'parse-failure', section: 'Fees' }), 3);
    assert.equal(count({ code: 'trades-not-stocks' }), 3);
    assert.equal(count({ code: 'schwab-action', section: 'Schwab' }), 3);
    assert.equal(count({ code: 'securities-lending', section: 'X' }), 3);
    // Imported before warnings had codes.
    assert.equal(count({ section: 'Corporate Actions' }), 3);
    assert.equal(count({ code: 'stock-transfer', section: 'Transfers' }), 0);
    assert.equal(count({ section: 'Cash Report' }), 0);
    assert.equal(count({ kind: 'unknown' }), 0);
    // A note from the parser is not a row.
    assert.equal(count({ kind: 'parse-failure', rowCount: 0 }), 0);
  });

  void it('keeps the options with the result', () => {
    assert.equal(
      calculate2024({ options: newSessionOptions }).summary.options,
      newSessionOptions,
    );
    assert.equal(calculate2024({}).summary.options, undefined);
  });
});

// PLN 15 withheld and credited in 2023, refunded in 2024.
const refunded = (refundCreditClaimedPln?: number) =>
  calculate2024({
    dividends: [
      makeDiv({ date: new Date(2023, 5, 1), amount: 100, exchangeRate: 1 }),
    ],
    withholdingTaxes: [
      makeTax({ date: new Date(2023, 5, 1), amount: -15, exchangeRate: 1 }),
      makeTax({ date: new Date(2024, 2, 1), amount: 15, exchangeRate: 1 }),
    ],
    refundCreditClaimedPln,
  });

void describe('add-back of refunded dividend tax (art. 45 ust. 3a updof)', () => {
  void it('assumes a full credit and says so when the claim is unknown', () => {
    const result = refunded();
    assert.equal(result.pit38[51], 15);
    const notice = result.find('refund-add-back-assumed');
    assert.deepEqual([notice?.severity, notice?.count], ['info', 1]);
    assert.equal(notice?.details?.[0]?.amountPln, 15);
  });

  void it('adds back nothing when no credit was claimed', () => {
    const { pit38, summary, codes } = refunded(0);
    assert.equal(pit38[51], 0);
    assert.equal(summary.totalDividendAddBackPln, 0);
    assert.equal(summary.dividendTaxOwedPln, 0);
    assert.deepEqual(codes, []);
  });

  void it('adds back at most the claimed credit', () => {
    assert.equal(refunded(5).pit38[51], 5);
    assert.equal(refunded(40).pit38[51], 15);
  });

  void it('raises nothing without a refund', () => {
    assert.deepEqual(calculate2024({}).codes, []);
  });
});
