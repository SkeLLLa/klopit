import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { ibkrDefinition } from '../src/core/parsers/ibkr/index.js';
import { calculateTaxes } from '../src/core/tax/calculator.js';
import {
  calculateCapitalGains,
  type CarryInWarning,
} from '../src/core/tax/capital-gains.js';
import type {
  CalculationNotice,
  EnrichedTrade,
  EnrichedTransactionFee,
  ParsedStatement,
  TaxPeriod,
  Trade,
} from '../src/core/types.js';
import { isTaxFormIncomplete } from '../src/lib/utils/tax-form-status.js';

const fixturesDir = join(import.meta.dirname, 'fixtures', 'ib');

const taxPeriod2026: TaxPeriod = {
  year: 2026,
  from: new Date(2026, 0, 1),
  to: new Date(2026, 11, 31),
};

const taxPeriod2010: TaxPeriod = {
  year: 2010,
  from: new Date(2010, 0, 1),
  to: new Date(2010, 11, 31),
};

function parseFixture(filename: string): ParsedStatement {
  const text = readFileSync(join(fixturesDir, filename), 'utf-8');
  const parser = ibkrDefinition.createParser();
  for (const line of text.split('\n')) parser.feed({ line });
  return parser.finish();
}

function parseLines(lines: string[]): ParsedStatement {
  const parser = ibkrDefinition.createParser();
  for (const line of lines) parser.feed({ line });
  return parser.finish();
}

function enrich(args: {
  statement: ParsedStatement;
  rate: number | ((trade: Trade) => number);
}): EnrichedTrade[] {
  const { statement, rate } = args;
  return statement.trades.map((trade) => {
    const exchangeRate = typeof rate === 'number' ? rate : rate(trade);
    return {
      ...trade,
      exchangeRate,
      commissionExchangeRate: exchangeRate,
      rateUnavailable: false,
    };
  });
}

function runCapitalGains(args: {
  trades: EnrichedTrade[];
  taxPeriod?: TaxPeriod;
}): {
  results: ReturnType<typeof calculateCapitalGains>;
  warnings: CarryInWarning[];
} {
  const warnings: CarryInWarning[] = [];
  const results = calculateCapitalGains({
    trades: args.trades,
    corporateActions: [],
    carryInPositions: [],
    taxPeriod: args.taxPeriod ?? taxPeriod2026,
    onWarning: (warning) => warnings.push(warning),
  });
  return { results, warnings };
}

function approx(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${String(expected)}, got ${String(actual)}`,
  );
}

function makeLongTrade(overrides: Partial<EnrichedTrade>): EnrichedTrade {
  return {
    symbol: 'AAPL',
    currency: 'USD',
    datetime: new Date(2026, 0, 15),
    quantity: 10,
    price: 100,
    proceeds: 0,
    commission: 0,
    commissionCurrency: 'USD',
    type: 'buy',
    exchangeRate: 4,
    commissionExchangeRate: 4,
    rateUnavailable: false,
    ...overrides,
  };
}

const warningsForCoverIn = (year: number) =>
  runCapitalGains({
    trades: [
      makeLongTrade({
        datetime: new Date(year, 5, 1),
        positionEffect: 'close',
      }),
    ],
  }).warnings.map((w) => w.kind);

const summaryWithMerger = (year: number) =>
  calculateTaxes({
    trades: [
      makeLongTrade({
        datetime: new Date(2025, 5, 1),
        type: 'sell',
        proceeds: 1000,
        positionEffect: 'open',
        account: 'ibkr:U1',
      }),
    ],
    dividends: [],
    withholdingTaxes: [],
    corporateActions: [
      {
        type: 'merger',
        symbol: 'AAPL',
        datetime: new Date(year, 1, 10),
        numerator: 1,
        denominator: 1,
        cashPerShare: 90,
        cashCurrency: 'USD',
        account: 'ibkr:U1',
        cashExchangeRate: 4,
        cashRateUnavailable: false,
      },
    ],
    carryInPositions: [],
    taxPeriod: taxPeriod2026,
  }).summary;

void describe('IBKR short sales', () => {
  void it('matches covers FIFO and reproduces the statement realized P/L', () => {
    const statement = parseFixture('short-sale.csv');
    const { results, warnings } = runCapitalGains({
      trades: enrich({ statement, rate: 4 }),
    });

    // Two covers close the short position: no buy rows remain as long lots,
    // and no result is recorded for the opening sells themselves.
    assert.equal(results.length, 2);
    assert.ok(results.every((r) => r.type === 'sell' && r.short === true));
    assert.equal(warnings.length, 0);

    const first = results[0];
    assert.equal(first.symbol, 'TSLA');
    assert.deepEqual(first.datetime, new Date(2026, 5, 26, 11, 26, 6));
    assert.deepEqual(first.openedAt, new Date(2026, 5, 25, 15, 44, 16));
    assert.equal(first.quantity, 6);
    approx(first.proceedsPln, 8977.68);
    approx(first.costPln, 9232.809810608001);
    approx(first.gainLossPln, -255.1298106080012);
    approx(first.sellCommissionPln ?? 0, 1.035109608);
    assert.equal(first.rateUnavailable, false);
    assert.equal(first.costBasisMissing, undefined);

    const second = results[1];
    assert.deepEqual(second.datetime, new Date(2026, 6, 28, 10, 52, 10));
    assert.deepEqual(second.openedAt, new Date(2026, 5, 25, 15, 44, 16));
    assert.equal(second.quantity, 10);
    approx(second.proceedsPln, 14971.68);
    approx(second.costPln, 12200.494926207999);
    approx(second.gainLossPln, 2771.1850737920013);

    // The two results together equal IBKR's Realized P/L column in USD × rate.
    const totalGain = results.reduce((sum, r) => sum + r.gainLossPln, 0);
    approx(totalGain, (-63.782453 + 692.796269) * 4, 1e-4);
  });

  void it('converts opening proceeds and cover costs at each leg’s own NBP rate', () => {
    const statement = parseFixture('short-sale.csv');
    const { results, warnings } = runCapitalGains({
      // Opening sells were on 2026-06-25, covers on 2026-06-26 / 2026-07-28.
      trades: enrich({
        statement,
        rate: (trade) => (trade.type === 'sell' ? 4 : 5),
      }),
    });

    assert.equal(warnings.length, 0);
    assert.equal(results.length, 2);

    // 6-share cover: proceeds at opening rate 4, cost at cover rate 5.
    approx(results[0].proceedsPln, 2244.42 * 4);
    approx(
      results[0].costPln,
      2307.6 * 5 + 0.34367525 * 5 + 0.43129567 * 0.6 * 4,
    );
    approx(results[0].gainLossPln, 2244.42 * 4 - results[0].costPln);

    // 10-share cover consumes the remaining 4 + the second opening 6.
    approx(results[1].proceedsPln, (1496.28 + 2246.64) * 4);
    approx(
      results[1].costPln,
      3049.2 * 5 + 0.35228725 * 5 + (0.43129567 * 0.4 + 0.398926034) * 4,
    );
  });

  void it('feeds closed shorts into PIT-38 section C and PIT/ZG totals', () => {
    const statement = parseFixture('short-sale.csv');
    const trades = enrich({ statement, rate: 4 });
    const taxes = calculateTaxes({
      trades,
      dividends: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2026,
      symbolCountryMap: new Map([['TSLA', 'US']]),
    });

    approx(taxes.summary.totalProceedsPln, 23949.36);
    approx(taxes.summary.totalCostPln, 21433.304736816);
    approx(taxes.summary.capitalGainPln, 2516.055263184);
    approx(taxes.pit38[22], 23949.36, 0.01);
    approx(taxes.pit38[23], 21433.3, 0.01);
    approx(taxes.pit38[28], 2516.06, 0.01);
    assert.equal(taxes.pit38[31], 2516);
    assert.equal(taxes.pit38[33], 478.04);
    assert.equal(taxes.pit38[35], 478);
    const us = taxes.pitZg.find((entry) => entry.country === 'US');
    assert.ok(us);
    approx(us.proceedsPln ?? 0, 23949.36);
    approx(us.costPln ?? 0, 21433.304736816);
    assert.equal(taxes.summary.unmatchedShortCoverCount, 0);
    assert.equal(isTaxFormIncomplete(taxes.summary), false);
  });

  void it('keeps long trades unchanged when the broker marks the sell closing', () => {
    const buy = makeLongTrade({
      datetime: new Date(2026, 0, 15),
      type: 'buy',
      positionEffect: 'open',
    });
    const sell = makeLongTrade({
      datetime: new Date(2026, 5, 15),
      quantity: 10,
      price: 120,
      proceeds: 1200,
      type: 'sell',
      exchangeRate: 4.5,
      commissionExchangeRate: 4.5,
      positionEffect: 'close',
    });

    const { results, warnings } = runCapitalGains({ trades: [buy, sell] });
    assert.equal(warnings.length, 0);
    assert.equal(results.length, 2);
    assert.equal(results[0].type, 'buy');
    assert.equal(results[0].short, undefined);
    assert.equal(results[1].type, 'sell');
    assert.equal(results[1].short, undefined);
    approx(results[1].proceedsPln, 5400);
    approx(results[1].costPln, 4000);
    approx(results[1].gainLossPln, 1400);
  });

  void it('leaves an open short open at year end and warns instead of a shortfall', () => {
    const statement = parseFixture('short-sale.csv');
    // Import only the two opening sells.
    const openSells = enrich({
      statement: {
        ...statement,
        trades: statement.trades.filter((t) => t.positionEffect === 'open'),
      },
      rate: 4,
    });
    const { results, warnings } = runCapitalGains({ trades: openSells });

    assert.equal(results.length, 0);
    assert.equal(warnings.length, 1);
    const warning = warnings[0];
    assert.equal(warning.kind, 'short-position-open');
    assert.equal(warning.instrument, 'TSLA');
    assert.equal(warning.isin, 'US88160R1014');
    assert.equal(warning.account, 'ibkr:U0000000');
    assert.equal(warning.quantity, 16);
    assert.deepEqual(warning.openedAt, new Date(2026, 5, 25, 15, 44, 16));

    const taxes = calculateTaxes({
      trades: openSells,
      dividends: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2026,
    });
    assert.equal(taxes.summary.totalProceedsPln, 0);
    assert.equal(taxes.summary.unmatchedShortCoverCount, 0);
    assert.equal(isTaxFormIncomplete(taxes.summary), false);
  });

  void it('flags a cover without an opening short and marks the form incomplete', () => {
    const statement = parseFixture('short-sale.csv');
    const coverBuys = enrich({
      statement: {
        ...statement,
        trades: statement.trades.filter((t) => t.positionEffect === 'close'),
      },
      rate: 4,
    });
    const { results, warnings } = runCapitalGains({ trades: coverBuys });

    // No short to close: the buys remain long lots and each cover is flagged.
    assert.equal(results.length, 2);
    assert.ok(results.every((r) => r.type === 'buy'));
    const unmatched = warnings.filter(
      (w) => w.kind === 'short-cover-unmatched',
    );
    assert.equal(unmatched.length, 2);
    assert.deepEqual(
      unmatched.map((w) => w.quantity),
      [6, 10],
    );

    const taxes = calculateTaxes({
      trades: coverBuys,
      dividends: [],
      withholdingTaxes: [],
      corporateActions: [],
      carryInPositions: [],
      taxPeriod: taxPeriod2026,
    });
    assert.equal(taxes.summary.unmatchedShortCoverCount, 2);
    assert.equal(isTaxFormIncomplete(taxes.summary), true);
    assert.equal(taxes.summary.totalProceedsPln, 0);
  });

  void it('determines a cross-year short in the cover year when both legs are imported', () => {
    const lines = [
      'Statement,Data,BrokerName,Interactive Brokers LLC',
      'Statement,Data,Period,"January 1, 2025 - December 31, 2025"',
      'Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Underlying,Listing Exch,Multiplier,Type,Code',
      'Financial Instrument Information,Data,Stocks,TSLA,TESLA INC,76792991,US88160R1014,TSLA,NASDAQ,1,COMMON,',
      'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code',
      'Trades,Data,Order,Stocks,USD,TSLA,"2025-12-20, 10:00:00",-10,374.07,375.12,3740.7,-0.43129567,-3740.26870433,0,0,O',
      'Trades,Data,Order,Stocks,USD,TSLA,"2026-06-26, 11:26:06",10,384.6,379.71,-3846,-0.34367525,3740.26870433,0,0,C',
    ];
    const statement = parseLines(lines);
    const trades = enrich({ statement, rate: 4 });

    const in2026 = runCapitalGains({ trades, taxPeriod: taxPeriod2026 });
    assert.equal(in2026.warnings.length, 0);
    assert.equal(in2026.results.length, 1);
    const result = in2026.results[0];
    assert.equal(result.short, true);
    assert.equal(result.datetime.getFullYear(), 2026);
    assert.equal(result.openedAt?.getFullYear(), 2025);
    assert.equal(result.quantity, 10);
    approx(result.proceedsPln, 3740.7 * 4);
    approx(result.costPln, 3846 * 4 + 0.34367525 * 4 + 0.43129567 * 4);

    // In 2025 nothing is determined yet: the position is still open at year end.
    const in2025 = runCapitalGains({
      trades,
      taxPeriod: {
        year: 2025,
        from: new Date(2025, 0, 1),
        to: new Date(2025, 11, 31),
      },
    });
    assert.equal(in2025.results.length, 0);
    assert.ok(
      in2025.warnings.some(
        (w) => w.kind === 'short-position-open' && w.quantity === 10,
      ),
    );
  });

  void it('applies a stock split to open short lots before the cover', () => {
    const base: EnrichedTrade = {
      symbol: 'TSLA',
      currency: 'USD',
      datetime: new Date(2026, 0, 10),
      quantity: 10,
      price: 100,
      proceeds: 1000,
      commission: 0,
      commissionCurrency: 'USD',
      type: 'sell',
      exchangeRate: 1,
      commissionExchangeRate: 1,
      rateUnavailable: false,
      positionEffect: 'open',
      account: 'ibkr:U1',
    };
    const cover: EnrichedTrade = {
      ...base,
      datetime: new Date(2026, 2, 10),
      quantity: 20,
      price: 40,
      proceeds: 0,
      type: 'buy',
      positionEffect: 'close',
    };
    const warnings: CarryInWarning[] = [];
    const results = calculateCapitalGains({
      trades: [base, cover],
      corporateActions: [
        {
          type: 'stock-split',
          symbol: 'TSLA',
          datetime: new Date(2026, 1, 10),
          numerator: 2,
          denominator: 1,
          account: 'ibkr:U1',
          cashExchangeRate: 0,
          cashRateUnavailable: false,
        },
      ],
      carryInPositions: [],
      taxPeriod: taxPeriod2026,
      onWarning: (warning) => warnings.push(warning),
    });

    assert.equal(warnings.length, 0);
    assert.equal(results.length, 1);
    assert.equal(results[0].short, true);
    assert.equal(results[0].quantity, 20);
    approx(results[0].proceedsPln, 1000);
    approx(results[0].costPln, 800);
    approx(results[0].gainLossPln, 200);
  });

  void it('propagates a missing NBP rate from either short leg', () => {
    const statement = parseFixture('short-sale.csv');
    const trades = enrich({
      statement,
      rate: (trade) => (trade.type === 'sell' ? 4 : 5),
    });
    // Mark the first opening sell and the first cover as missing a rate.
    const missingRate = trades.map((trade, index) => {
      if (index === 0 || index === 2) {
        return {
          ...trade,
          exchangeRate: 0,
          commissionExchangeRate: 0,
          rateUnavailable: true,
        };
      }
      return trade;
    });
    const { results, warnings } = runCapitalGains({ trades: missingRate });
    assert.equal(warnings.length, 0);
    assert.equal(results[0].rateUnavailable, true);
    assert.equal(results[0].costRateUnavailable, true);
    approx(results[0].proceedsPln, 0);
    approx(results[0].costPln, 0);
    assert.equal(results[1].rateUnavailable, true);
    assert.equal(results[1].costRateUnavailable, false);
  });

  // The two flip rows and their closed lots come from IBKR's published sample:
  // https://www.interactivebrokers.eu/images/common/Statements/sample_html_hedge_fund_master.htm
  // The opening rows are rebuilt from the closed lots' basis.
  void it('splits C;O trades into a close and an opposite open', () => {
    const statement = parseFixture('short-flip.csv');
    assert.deepEqual(
      statement.trades.map((t) => t.positionEffect),
      ['open', 'open', 'close-open', 'close-open'],
    );
    const { results, warnings } = runCapitalGains({
      trades: enrich({ statement, rate: 1 }),
      taxPeriod: taxPeriod2010,
    });

    const cover = results.find((r) => r.short);
    assert.ok(cover);
    assert.equal(cover.quantity, 114);
    approx(cover.gainLossPln, -3.96, 0.01);
    approx(cover.coverCommissionPln ?? 0, (1.08 * 114) / 309);
    const long = results.find((r) => r.type === 'buy' && r.symbol === 'GEC');
    assert.equal(long?.quantity, 195);

    const sell = results.find((r) => r.type === 'sell' && !r.short);
    assert.ok(sell);
    assert.equal(sell.quantity, 12);
    assert.equal(sell.costBasisMissing, undefined);
    approx(sell.gainLossPln, -1.55, 0.01);

    assert.deepEqual(
      warnings.map((w) => [w.kind, 'quantity' in w ? w.quantity : undefined]),
      [['short-position-open', 671]],
    );
  });

  void it('keeps C;O trades flagged when the closed side is not imported', () => {
    const statement = parseFixture('short-flip.csv');
    const { results, warnings } = runCapitalGains({
      trades: enrich({
        statement: {
          ...statement,
          trades: statement.trades.filter(
            (t) => t.positionEffect === 'close-open',
          ),
        },
        rate: 1,
      }),
      taxPeriod: taxPeriod2010,
    });
    assert.deepEqual(warnings.map((w) => w.kind).toSorted(), [
      'short-cover-unmatched',
      'shortfall-add-carry-in',
    ]);
    const sell = results.find((r) => r.type === 'sell');
    assert.equal(sell?.costBasisMissing, true);
  });

  void it('accepts a C;O sell that closes a carry-in position', () => {
    const warnings: CarryInWarning[] = [];
    const results = calculateCapitalGains({
      trades: [
        makeLongTrade({
          type: 'sell',
          quantity: 15,
          proceeds: 1500,
          positionEffect: 'close-open',
        }),
      ],
      corporateActions: [],
      carryInPositions: [
        {
          symbol: 'AAPL',
          quantity: 10,
          year: 2025,
          costPln: 3000,
          costMissing: false,
          rateUnavailable: false,
        },
      ],
      taxPeriod: taxPeriod2026,
      onWarning: (warning) => warnings.push(warning),
    });
    assert.equal(results.length, 1);
    approx(results[0].gainLossPln, 1000);
    assert.deepEqual(
      warnings.map((w) => w.kind),
      ['short-position-open'],
    );
  });

  void it('reports unmatched covers up to the tax year end only', () => {
    assert.deepEqual(warningsForCoverIn(2025), ['short-cover-unmatched']);
    assert.deepEqual(warningsForCoverIn(2026), ['short-cover-unmatched']);
    assert.deepEqual(warningsForCoverIn(2027), []);
  });

  void it('reports a short open during a merger and marks the form incomplete', () => {
    assert.equal(summaryWithMerger(2026).mergedShortCount, 1);
    assert.equal(isTaxFormIncomplete(summaryWithMerger(2026)), true);
    assert.equal(summaryWithMerger(2025).mergedShortCount, 0);
    assert.equal(summaryWithMerger(2027).mergedShortCount, 0);
  });
});

// Short 10 at 100, covered at 60. US trades settle on the next business day.
const shortOpen = makeLongTrade({
  type: 'sell',
  datetime: new Date(2026, 0, 12, 10),
  proceeds: 1000,
  positionEffect: 'open',
  exchangeRate: 1,
  commissionExchangeRate: 1,
  account: 'ibkr:U1',
});
const shortCover = (
  month: number,
  day: number,
  overrides: Partial<EnrichedTrade> = {},
) =>
  makeLongTrade({
    datetime: new Date(2026, month - 1, day, 10),
    price: 60,
    positionEffect: 'close',
    exchangeRate: 1,
    commissionExchangeRate: 1,
    account: 'ibkr:U1',
    ...overrides,
  });
const borrowFee = (
  month: number,
  day: number,
  overrides: Partial<EnrichedTransactionFee> = {},
): EnrichedTransactionFee => ({
  symbol: 'AAPL',
  currency: 'USD',
  datetime: new Date(2026, month - 1, day),
  amount: 100,
  description: 'Borrow Fee',
  exchangeRate: 1,
  rateUnavailable: false,
  ...overrides,
});
const runShort = (args: {
  trades: EnrichedTrade[];
  fees?: EnrichedTransactionFee[];
  split?: { month: number; ratio: number };
}) => {
  const notices: CalculationNotice[] = [];
  const results = calculateCapitalGains({
    trades: args.trades,
    corporateActions: args.split
      ? [
          {
            type: 'stock-split',
            symbol: 'AAPL',
            datetime: new Date(2026, args.split.month - 1, 1),
            numerator: args.split.ratio,
            denominator: 1,
            cashExchangeRate: 0,
            cashRateUnavailable: false,
          },
        ]
      : [],
    carryInPositions: [],
    taxPeriod: taxPeriod2026,
    borrowFees: args.fees,
    onNotice: (notice) => notices.push(notice),
  });
  return { results, codes: notices.map((n) => n.code), notices };
};

const costOf = (month: number, day: number) => {
  const { results, codes } = runShort({
    trades: [shortOpen, shortCover(2, 2)],
    fees: [borrowFee(month, day)],
  });
  return [results[0].costPln, ...codes];
};

const costWith = (overrides: Partial<EnrichedTransactionFee>) =>
  runShort({
    trades: [shortOpen, shortCover(2, 2)],
    fees: [borrowFee(1, 20, overrides)],
  }).results[0].costPln;

void describe('short sales: borrow fees and opening-sale tax', () => {
  void it('deducts fees with the cover (art. 24 ust. 13-14)', () => {
    const { results, codes } = runShort({
      trades: [shortOpen, shortCover(2, 2)],
      fees: [borrowFee(1, 20)],
    });
    assert.equal(results[0].proceedsPln, 1000);
    assert.equal(results[0].costPln, 700);
    assert.equal(results[0].gainLossPln, 300);
    approx(results[0].taxPln, 57);
    assert.deepEqual(codes, []);
  });

  void it('leaves them out when none are passed', () => {
    const { results } = runShort({ trades: [shortOpen, shortCover(2, 2)] });
    assert.equal(results[0].costPln, 600);
  });

  void it('deducts only the covered half', () => {
    const { results, codes } = runShort({
      trades: [shortOpen, shortCover(2, 2, { quantity: 5 })],
      fees: [borrowFee(1, 20)],
    });
    assert.equal(results[0].costPln, 300 + 50);
    assert.deepEqual(codes, []);
  });

  void it('counts from settlement of the sale to settlement of the cover', () => {
    // Monday 12 January settles on the 13th, Monday 2 February on the 3rd.
    assert.deepEqual(costOf(1, 12), [600, 'borrow-fee-unallocated']);
    assert.deepEqual(costOf(1, 13), [700]);
    assert.deepEqual(costOf(2, 3), [700]);
    assert.deepEqual(costOf(2, 4), [600, 'borrow-fee-unallocated']);
  });

  void it('matches the instrument and, when known, the account', () => {
    assert.equal(costWith({ account: 'ibkr:U1' }), 700);
    assert.equal(costWith({ account: 'ibkr:U2' }), 600);
    assert.equal(costWith({ symbol: 'TSLA' }), 600);
  });

  void it('reports unallocated fees of the tax year only', () => {
    const { notices } = runShort({
      trades: [shortOpen, shortCover(2, 2)],
      fees: [
        borrowFee(6, 1, { exchangeRate: 4 }),
        borrowFee(6, 1, { datetime: new Date(2025, 5, 1) }),
      ],
    });
    assert.equal(notices.length, 1);
    assert.equal(notices[0].severity, 'info');
    assert.equal(notices[0].count, 1);
    assert.equal(notices[0].details?.[0].amountPln, 400);
  });

  void it('spreads a fee by shares of the same unit across a later split', () => {
    // Two shorts of 10 are open on the fee date. The second is covered after a
    // 4:1 split as 40 shares, but it was half of the borrowed shares.
    const { results } = runShort({
      trades: [
        shortOpen,
        shortOpen,
        shortCover(2, 2),
        shortCover(4, 1, { quantity: 40, price: 15 }),
      ],
      fees: [borrowFee(1, 20)],
      split: { month: 3, ratio: 4 },
    });
    assert.deepEqual(
      results.map((r) => r.costPln),
      [650, 650],
    );
  });

  void it('flags the cover when the fee has no NBP rate', () => {
    const { results } = runShort({
      trades: [shortOpen, shortCover(2, 2)],
      fees: [borrowFee(1, 20, { exchangeRate: 0, rateUnavailable: true })],
    });
    assert.equal(results[0].rateUnavailable, true);
    assert.equal(results[0].costRateUnavailable, true);
  });

  void it('counts a cover, and its fees, in the year it settles', () => {
    const trades = [
      shortOpen,
      shortCover(12, 31, {
        taxDate: new Date(2027, 0, 4),
        taxDateEstimated: true,
      }),
    ];
    const { results, codes } = runShort({ trades, fees: [borrowFee(12, 30)] });
    assert.deepEqual(results, []);
    assert.deepEqual(codes, [
      'settlement-estimated-year-end',
      'settles-next-year',
    ]);
  });

  void it('keeps the foreign tax of the opening sale and prorates it', () => {
    const { results } = runShort({
      trades: [
        { ...shortOpen, foreignTax: 30, foreignTaxExchangeRate: 4 },
        shortCover(2, 2, { quantity: 4 }),
        shortCover(3, 2, { quantity: 6 }),
      ],
    });
    assert.deepEqual(
      results.map((r) => [r.foreignTaxOriginal, r.foreignTaxPln]),
      [
        [12, 48],
        [18, 72],
      ],
    );
  });
});
