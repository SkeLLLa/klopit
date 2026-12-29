import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  findYearEndProblems,
  yearEndDisposals,
  type PreviousYearSession,
} from '../src/core/tax/year-end.js';
import type { CalculationOptions, Trade } from '../src/core/types.js';

/** A US trade; on 31 December 2026 it settles on 4 January 2027. */
const trade = (overrides: Partial<Trade> = {}): Trade => ({
  symbol: 'AAPL',
  currency: 'USD',
  datetime: new Date(2026, 11, 31, 15, 30),
  quantity: 10,
  price: 100,
  proceeds: 1000,
  commission: 0,
  commissionCurrency: 'USD',
  type: 'sell',
  ...overrides,
});

const shortCover = [
  trade({ datetime: new Date(2026, 10, 2), positionEffect: 'open' }),
  // The row does not say that it closes a short.
  trade({ type: 'buy', quantity: 4, proceeds: -300 }),
];

const options = (
  overrides: Partial<CalculationOptions> = {},
): CalculationOptions => ({
  tradeDateBasis: 'settlement',
  dividendCreditCap: 'treaty',
  shortBorrowFees: 'deduct',
  reduceAdrFeesFromDividends: false,
  ...overrides,
});

const before = (
  trades: Trade[],
  overrides: Partial<PreviousYearSession> = {},
): PreviousYearSession => ({
  tradeDateBasis: 'settlement',
  calculated: true,
  hasTrades: trades.length > 0,
  disposals: yearEndDisposals({ trades, year: 2026 }),
  ...overrides,
});

const find = (args: {
  trades: Trade[];
  sessions: PreviousYearSession[];
  options?: Partial<CalculationOptions>;
}) => {
  const result = findYearEndProblems({
    trades: args.trades,
    year: 2027,
    options: options(args.options),
    previousYearSessions: args.sessions,
  });
  return {
    answer: result.boundarySales,
    found: result.notices.map((n) => [n.code, n.count]),
  };
};

const quantities = (trades: Trade[]) =>
  yearEndDisposals({ trades, year: 2026 }).map((sale) => sale.quantity);

void describe('yearEndDisposals', () => {
  void it('takes December sales and earlier ones that settle later', () => {
    assert.deepEqual(
      quantities([
        trade({ datetime: new Date(2026, 5, 1), quantity: 1 }),
        trade({ datetime: new Date(2026, 11, 1), quantity: 2 }),
        trade({
          datetime: new Date(2026, 10, 30),
          settlementDate: new Date(2027, 0, 4),
          quantity: 3,
        }),
        trade({ datetime: new Date(2027, 0, 4), quantity: 4 }),
      ]),
      [3, 2],
    );
  });

  void it('leaves out purchases and new shorts', () => {
    assert.deepEqual(
      quantities([
        trade({ type: 'buy' }),
        trade({ symbol: 'MSFT', positionEffect: 'open' }),
      ]),
      [],
    );
  });

  // Art. 24 ust. 13 updof: income from a short arises when it is closed.
  void it('takes a buy that covers a short, marked or not', () => {
    assert.deepEqual(quantities(shortCover), [4]);
    assert.deepEqual(
      quantities([
        trade({ type: 'buy', quantity: 5, positionEffect: 'close' }),
      ]),
      [5],
    );
  });
});

void describe('findYearEndProblems', () => {
  void it('finds a short cover that neither year counts', () => {
    const args = { trades: [], sessions: [before(shortCover)] };
    assert.deepEqual(
      find({ ...args, options: { tradeDateBasis: 'trade' } }).found,
      [['basis-switch-gap', 1]],
    );
    assert.deepEqual(find(args).found, [['boundary-sales-missing', 1]]);
  });

  void it('counts equal fills one by one', () => {
    const two = [trade(), trade()];
    assert.deepEqual(
      find({ trades: [trade()], sessions: [before(two)] }).found,
      [['boundary-sales-missing', 1]],
    );
    assert.deepEqual(find({ trades: two, sessions: [before(two)] }).found, []);
  });

  void it('accepts a sale entered by hand in other lots or at another time', () => {
    const typed = [
      trade({ datetime: new Date(2026, 11, 31), quantity: 6, proceeds: 600 }),
      trade({ datetime: new Date(2026, 11, 31), quantity: 4, proceeds: 400 }),
    ];
    assert.deepEqual(
      find({ trades: typed, sessions: [before([trade()])] }).found,
      [],
    );
  });

  void it('needs no answer when the year before left every sale out', () => {
    const trades = [trade()];
    assert.equal(
      find({ trades, sessions: [before(trades)] }).answer,
      'this-year',
    );
    assert.equal(find({ trades, sessions: [] }).answer, undefined);
    const uncalculated = before(trades, { calculated: false });
    assert.equal(find({ trades, sessions: [uncalculated] }).answer, undefined);
  });

  void it('disputes an answer only for the sales it is wrong about', () => {
    const msft = trade({ symbol: 'MSFT' });
    const sessions = [
      before([trade()]),
      before([msft], { tradeDateBasis: 'trade' }),
    ];
    const trades = [trade(), msft];
    const gap = find({
      trades,
      sessions,
      options: { boundarySales: 'previous-year' },
    });
    assert.deepEqual(gap.found, [['basis-switch-gap', 1]]);
    const doubled = find({
      trades,
      sessions,
      options: { boundarySales: 'this-year' },
    });
    assert.deepEqual(doubled.found, [['boundary-sales-doubled', 1]]);
  });
});
