import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import type { CalculationNotice } from '../src/core/types.js';
import { m } from '../src/lib/paraglide/messages.js';
import { InputsChangedError } from '../src/lib/services/session.js';
import {
  copyBlockReason,
  describeCalculationError,
  DOCS,
  DRAFT_NOTICES,
  exceedsSolidarityLevyThreshold,
  hasIncompleteCounts,
  isTaxFormIncomplete,
  NOTICE_CONTENT,
} from '../src/lib/utils/tax-form-status.js';

const draft: CalculationNotice = {
  code: 'boundary-sales-undecided',
  severity: 'draft',
  count: 1,
};
const info: CalculationNotice = {
  code: 'settles-next-year',
  severity: 'info',
  count: 2,
};

void describe('isTaxFormIncomplete', () => {
  void it('is false without a summary or with zero counts', () => {
    assert.equal(isTaxFormIncomplete(undefined), false);
    assert.equal(isTaxFormIncomplete({}), false);
    assert.equal(isTaxFormIncomplete({ unassignedOverlapCount: 0 }), false);
  });

  void it('is true for each draft reason', () => {
    for (const key of [
      'missingRateCount',
      'missingCostCount',
      'inconsistentCarryInCount',
      'unassignedOverlapCount',
      'unmatchedShortCoverCount',
      'mergedShortCount',
    ] as const) {
      assert.equal(isTaxFormIncomplete({ [key]: 1 }), true, key);
    }
  });
});

const years = { previousYear: '2025', year: '2026', nextYear: '2027' };

void describe('calculation notices', () => {
  void it('blocks copying on a draft notice', () => {
    const incomplete = isTaxFormIncomplete({ notices: [info, draft] });
    assert.equal(copyBlockReason({ stale: false, incomplete }), 'incomplete');
  });

  void it('does not block copying on an info notice', () => {
    const incomplete = isTaxFormIncomplete({ notices: [info] });
    assert.equal(copyBlockReason({ stale: false, incomplete }), null);
  });

  void it('keeps notices apart from the counts', () => {
    assert.equal(hasIncompleteCounts({}), false);
    assert.equal(hasIncompleteCounts({ missingCostCount: 1 }), true);
  });

  void it('tells how to clear every draft notice', () => {
    for (const [code, content] of Object.entries(DRAFT_NOTICES)) {
      assert.ok(content.action(years).length > 0, code);
    }
  });

  void it('has a title and a text for every code, naming the right year', () => {
    for (const [code, content] of Object.entries(NOTICE_CONTENT)) {
      assert.ok(content.title(years).length > 0, code);
      assert.ok(content.text(years).length > 0, code);
      assert.match(content.docs.path, /^\/docs\//, code);
    }
    assert.match(NOTICE_CONTENT['settles-next-year'].title(years), /2027/);
    assert.match(
      NOTICE_CONTENT['boundary-sales-undecided'].title(years),
      /2025/,
    );
  });
});

void describe('docs links', () => {
  void it('point to a section that exists', () => {
    for (const { path } of Object.values(DOCS)) {
      const [route, section] = path.split('#');
      const page = readFileSync(`src/routes${route}/+page.svelte`, 'utf8');
      if (section) assert.ok(page.includes(`<section id="${section}"`), path);
    }
  });

  void it('lead from mergers and short sales to their rules', () => {
    for (const [code, path] of [
      ['merger-unclassified', '/docs/ibkr#mergers'],
      ['merger-value-missing', '/docs/ibkr#mergers'],
      ['merger-cash-mismatch', '/docs/ibkr#mergers'],
      ['borrow-fee-unallocated', '/docs/ibkr#short-sales'],
    ] as const) {
      assert.equal(NOTICE_CONTENT[code].docs.path, path, code);
    }
  });

  void it('explains what each way of clearing an unclear reversal does', () => {
    const { text, action } = DRAFT_NOTICES['reversal-ambiguous'];
    assert.match(text(years), /disappears from 2026/);
    assert.match(text(years), /2026 keeps its full tax/);
    assert.match(action(years), /delete the reversal/);
  });
});

void describe('describeCalculationError', () => {
  void it('translates InputsChangedError', () => {
    assert.equal(
      describeCalculationError(new InputsChangedError()),
      m.tradeinput_inputs_changed(),
    );
  });

  void it('wraps other errors with their message', () => {
    assert.match(describeCalculationError(new Error('boom')), /boom/);
    assert.match(describeCalculationError('plain'), /plain/);
  });
});

const exceeds = (gain: number, losses: number, year = 2026) =>
  exceedsSolidarityLevyThreshold({ pit38: { 28: gain, 30: losses }, year });

// Art. 30h updof: 4% on income above PLN 1,000,000, losses subtracted first
// (KIS 702679).
void describe('exceedsSolidarityLevyThreshold', () => {
  void it('compares the gain after prior-year losses with PLN 1,000,000', () => {
    assert.equal(exceeds(1_000_000, 0), false);
    assert.equal(exceeds(1_000_000.01, 0), true);
    assert.equal(exceeds(1_200_000, 200_000), false);
    assert.equal(exceeds(1_200_000, 199_999), true);
  });

  void it('does not apply before 2019', () => {
    assert.equal(exceeds(2_000_000, 0, 2018), false);
  });
});

void describe('copyBlockReason', () => {
  void it('is null when neither stale nor incomplete', () => {
    assert.equal(copyBlockReason({ stale: false, incomplete: false }), null);
  });

  void it('reports incomplete results', () => {
    assert.equal(
      copyBlockReason({ stale: false, incomplete: true }),
      'incomplete',
    );
  });

  void it('reports a stale session', () => {
    assert.equal(copyBlockReason({ stale: true, incomplete: false }), 'stale');
  });

  void it('lets stale win over incomplete', () => {
    assert.equal(copyBlockReason({ stale: true, incomplete: true }), 'stale');
  });
});
