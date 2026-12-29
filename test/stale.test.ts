import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isSessionStale } from '../src/lib/utils/stale.js';

void describe('isSessionStale', () => {
  void it('returns false when never calculated', () => {
    assert.equal(
      isSessionStale({ calculatedAt: undefined, dataUpdatedAt: new Date() }),
      false,
    );
  });

  void it('returns false when no data update timestamp', () => {
    assert.equal(
      isSessionStale({ calculatedAt: new Date(), dataUpdatedAt: undefined }),
      false,
    );
  });

  void it('returns false when data updated before calc', () => {
    const earlier = new Date('2026-01-01T10:00:00Z');
    const later = new Date('2026-01-01T11:00:00Z');
    assert.equal(
      isSessionStale({ calculatedAt: later, dataUpdatedAt: earlier }),
      false,
    );
  });

  void it('returns false when timestamps are equal', () => {
    const t = new Date('2026-01-01T10:00:00Z');
    assert.equal(isSessionStale({ calculatedAt: t, dataUpdatedAt: t }), false);
  });

  void it('returns true when data updated after calc', () => {
    const earlier = new Date('2026-01-01T10:00:00Z');
    const later = new Date('2026-01-01T11:00:00Z');
    assert.equal(
      isSessionStale({ calculatedAt: earlier, dataUpdatedAt: later }),
      true,
    );
  });

  void it('returns true for a result of an app version without options', () => {
    // An old tab stores a result after the upgrade: it looks newer than the data.
    const dates = {
      calculatedAt: new Date('2026-01-01T11:00:00Z'),
      dataUpdatedAt: new Date('2026-01-01T10:00:00Z'),
    };
    assert.equal(isSessionStale({ ...dates, summary: {} }), true);
    assert.equal(
      isSessionStale({ ...dates, dataUpdatedAt: undefined, summary: {} }),
      true,
    );
    // Not loaded yet.
    assert.equal(isSessionStale({ ...dates, summary: undefined }), false);
    assert.equal(
      isSessionStale({
        ...dates,
        summary: {
          options: {
            tradeDateBasis: 'trade',
            dividendCreditCap: 'treaty',
            shortBorrowFees: 'exclude',
            reduceAdrFeesFromDividends: false,
          },
        },
      }),
      false,
    );
    assert.equal(
      isSessionStale({ ...dates, calculatedAt: undefined, summary: {} }),
      false,
    );
  });

  void it('compares what the result used from the year before', () => {
    const options = {
      tradeDateBasis: 'settlement',
      dividendCreditCap: 'treaty',
      shortBorrowFees: 'deduct',
      reduceAdrFeesFromDividends: false,
    } as const;
    const stale = (stored: string | undefined, previousYear?: string) =>
      isSessionStale({
        calculatedAt: new Date(),
        dataUpdatedAt: undefined,
        summary: { options, previousYear: stored },
        previousYear,
      });
    assert.equal(stale('[1]', '[1]'), false);
    assert.equal(stale('[1]', '[2]'), true);
    assert.equal(stale('[1]', '[]'), true);
    // A result from before this was stored used no earlier session.
    assert.equal(stale(undefined, '[]'), false);
    assert.equal(stale(undefined, '[1]'), true);
    // Not loaded.
    assert.equal(stale('[1]'), false);
  });
});
