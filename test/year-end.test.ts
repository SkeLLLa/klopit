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

/** A calculated session by trade date: it counts all these sales. */
const inTradeSession = (...trades: Trade[]) => [
  before(trades, { tradeDateBasis: 'trade' }),
];

const doubled = (ours: Trade[], theirs: Trade[]) =>
  find({
    trades: ours,
    sessions: inTradeSession(...theirs),
    options: { boundarySales: 'this-year' },
  }).found;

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
    const result = find({
      trades,
      sessions,
      options: { boundarySales: 'this-year' },
    });
    assert.deepEqual(result.found, [['boundary-sales-doubled', 1]]);
  });

  void describe('rows that differ between the sessions', () => {
    const midnight = new Date(2026, 11, 31);
    const typed = trade({ datetime: midnight });
    const thisYear = { boundarySales: 'this-year' } as const;

    void it('finds a sale typed in at another time or in one lot', () => {
      const fills = [
        trade({ quantity: 4, proceeds: 400 }),
        trade({ quantity: 6, proceeds: 600 }),
      ];
      for (const theirs of [[trade()], fills]) {
        const args = { trades: [typed], sessions: inTradeSession(...theirs) };
        assert.deepEqual(find({ ...args, options: thisYear }).found, [
          ['boundary-sales-doubled', 1],
        ]);
        assert.equal(find(args).answer, undefined);
      }
    });

    void it('asks when only the other session has it settled in December', () => {
      const settled = trade({ settlementDate: midnight });
      const args = { trades: [typed], sessions: [before([settled])] };
      assert.deepEqual(find(args), { answer: undefined, found: [] });
      assert.deepEqual(find({ ...args, options: thisYear }).found, [
        ['boundary-sales-doubled', 1],
      ]);
    });

    void it('disputes the answer "previous year" when it was left out', () => {
      const result = find({
        trades: [typed],
        sessions: [before([trade()])],
        options: { boundarySales: 'previous-year' },
      });
      assert.deepEqual(result.found, [['basis-switch-gap', 1]]);
    });

    void it('finds both problems when the lots settle in different years', () => {
      const sessions = [
        before([
          trade({ quantity: 4, settlementDate: midnight }),
          trade({ quantity: 6 }),
        ]),
      ];
      const codes = (boundarySales: 'this-year' | 'previous-year') =>
        find({ trades: [typed], sessions, options: { boundarySales } }).found;
      assert.deepEqual(codes('this-year'), [['boundary-sales-doubled', 1]]);
      assert.deepEqual(codes('previous-year'), [['basis-switch-gap', 1]]);
    });

    void it('leaves another sale of the same day alone', () => {
      // Seven shares cannot be a sale of ten.
      assert.deepEqual(doubled([typed], [trade({ quantity: 7 })]), []);
      // A row already matched is not used again.
      const other = trade({ datetime: midnight, quantity: 3, proceeds: 300 });
      assert.deepEqual(doubled([trade(), other], [trade()]), [
        ['boundary-sales-doubled', 1],
      ]);
      // Different accounts, days or instruments.
      const ibkr = trade({ account: 'ibkr:U1' });
      assert.deepEqual(
        doubled([{ ...typed, account: 'schwab:default' }], [ibkr]),
        [],
      );
      assert.deepEqual(
        doubled([typed], [trade({ datetime: new Date(2026, 11, 30) })]),
        [],
      );
      assert.deepEqual(doubled([typed], [trade({ symbol: 'MSFT' })]), []);
    });
  });
});
