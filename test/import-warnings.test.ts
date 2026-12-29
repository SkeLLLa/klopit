import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { ibkrDefinition } from '../src/core/parsers/ibkr/index.js';
import type { ImportWarning, SkippedRow } from '../src/core/types.js';
import { overwriteGetLocale } from '../src/lib/paraglide/runtime.js';
import {
  describeImportWarning,
  importWarningDocsPath,
  statementImportWarnings,
  warningsBeyondRows,
} from '../src/lib/services/import-warnings.js';
import {
  deriveImportWarnings,
  mergeImportWarnings,
} from '../src/lib/services/import.js';

function skipped(args: {
  section: string;
  kind: SkippedRow['kind'];
  line?: number;
}): SkippedRow {
  return {
    section: args.section,
    kind: args.kind,
    line: args.line ?? 0,
    rawLine: '',
  };
}

void describe('deriveImportWarnings', () => {
  void it('groups skipped rows by (section, kind) and counts them', () => {
    const warnings = deriveImportWarnings({
      skippedRows: [
        skipped({ section: 'Interest', kind: 'known-unsupported' }),
        skipped({ section: 'Interest', kind: 'known-unsupported' }),
        skipped({ section: 'Foobar', kind: 'unknown' }),
      ],
    });

    assert.equal(warnings.length, 2);
    const interest = warnings.find((w) => w.section === 'Interest');
    assert.ok(interest);
    assert.equal(interest.rowCount, 2);
    assert.equal(interest.kind, 'known-unsupported');
  });
});

void describe('warningsBeyondRows', () => {
  void it('returns notes and the rows of earlier page visits', () => {
    const row = skipped({ section: 'Interest', kind: 'known-unsupported' });
    const other = skipped({ section: 'Foobar', kind: 'unknown' });
    const note: ImportWarning = {
      section: 'Trades',
      kind: 'parse-failure',
      rowCount: 0,
      message: 'note',
    };
    const warnings = [
      ...deriveImportWarnings({ skippedRows: [row, row, other] }),
      note,
    ];
    const beyond = (shownRows: SkippedRow[]) =>
      warningsBeyondRows({ warnings, shownRows }).map((w) => [
        w.section,
        w.rowCount,
      ]);
    assert.deepEqual(beyond([]), [
      ['Foobar', 1],
      ['Interest', 2],
      ['Trades', 0],
    ]);
    assert.deepEqual(beyond([row, other]), [
      ['Interest', 1],
      ['Trades', 0],
    ]);
    assert.deepEqual(beyond([row, row, other]), [['Trades', 0]]);
  });
});

void describe('mergeImportWarnings', () => {
  void it('merges duplicate (section, kind) entries and sums rowCount', () => {
    const existing: ImportWarning[] = [
      {
        section: 'Interest',
        kind: 'known-unsupported',
        rowCount: 14,
        message: 'Interest: 14 rows skipped (section not yet supported)',
      },
    ];
    const incoming: ImportWarning[] = [
      {
        section: 'Interest',
        kind: 'known-unsupported',
        rowCount: 8,
        message: 'Interest: 8 rows skipped (section not yet supported)',
      },
      {
        section: 'Transaction Fees',
        kind: 'known-unsupported',
        rowCount: 3,
        message: 'Transaction Fees: 3 rows skipped (section not yet supported)',
      },
    ];

    const merged = mergeImportWarnings({
      warnings: [...existing, ...incoming],
    });

    assert.equal(merged.length, 2);
    const interest = merged.find((w) => w.section === 'Interest');
    assert.ok(interest);
    assert.equal(interest.rowCount, 22);
    assert.equal(
      interest.message,
      'Interest: 22 rows skipped (section not yet supported)',
    );
    const fees = merged.find((w) => w.section === 'Transaction Fees');
    assert.ok(fees);
    assert.equal(fees.rowCount, 3);
  });

  void it('preserves distinct (section, kind) combinations', () => {
    const merged = mergeImportWarnings({
      warnings: [
        {
          section: 'Trades',
          kind: 'parse-failure',
          rowCount: 1,
          message: 'Trades: 1 rows failed to parse',
        },
        {
          section: 'Trades',
          kind: 'known-unsupported',
          rowCount: 2,
          message: 'Trades: 2 rows skipped (section not yet supported)',
        },
      ],
    });

    assert.equal(merged.length, 2);
  });

  void it('returns empty list for empty input', () => {
    assert.deepEqual(mergeImportWarnings({ warnings: [] }), []);
  });

  void it('is idempotent for already-merged input', () => {
    const input: ImportWarning[] = [
      {
        section: 'Interest',
        kind: 'known-unsupported',
        rowCount: 14,
        message: 'Interest: 14 rows skipped (section not yet supported)',
      },
    ];
    assert.deepEqual(mergeImportWarnings({ warnings: input }), input);
  });
});

void describe('unknown kind (persisted by another app version)', () => {
  void it('does not throw when building a warning message', () => {
    const futureKind = 'from-the-future' as SkippedRow['kind'];
    const warnings = mergeImportWarnings({
      warnings: [
        { section: 'Interest', kind: futureKind, rowCount: 2, message: '' },
      ],
    });
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0]?.kind, futureKind);
    assert.equal(warnings[0]?.rowCount, 2);
    assert.equal(warnings[0]?.message, '');
  });
});

/** Warnings of one Corporate Actions row with this IBKR description. */
function corporateAction(description: string): ImportWarning[] {
  const parser = ibkrDefinition.createParser();
  for (const line of [
    'Corporate Actions,Header,Asset Category,Currency,Report Date,Date/Time,Description,Quantity,Proceeds,Value',
    `Corporate Actions,Data,Stocks,USD,2026-04-02,"2026-04-01, 20:25:00","${description}",10,0,0`,
  ]) {
    parser.feed({ line });
  }
  return statementImportWarnings({ statement: parser.finish() });
}

function skippedRowCodeOf(row: Partial<SkippedRow>): string | undefined {
  return deriveImportWarnings({
    skippedRows: [{ ...skipped({ section: 'x', kind: 'unknown' }), ...row }],
  })[0]?.code;
}

void describe('coded warnings', () => {
  afterEach(() => {
    overwriteGetLocale(() => 'en');
  });

  void it('gives each unsupported corporate action its own warning', () => {
    const cases = {
      'GE(US3696043013) Spinoff 1 for 4 (GEV, GE VERNOVA LLC, US36828A1016)':
        'spin-off',
      'XYZ(US0000000001) Subscribable Rights Issue 1 for 1 (XYZ.RTS, XYZ RIGHTS, US0000000002)':
        'rights-issue',
      'XYZ(US0000000001) Return of Capital (XYZ, XYZ INC, US0000000001)':
        'return-of-capital',
      'TWTR(US90184L1026) Merged(Acquisition) FOR USD 54.20 PER SHARE (TWTR, TWITTER INC, US90184L1026)':
        'merger-not-imported',
      'XYZ(US0000000001) Tendered to US0000000003 1 FOR 1 (XYZ, XYZ INC, US0000000001)':
        'merger-not-imported',
      'XYZ(US0000000001) Merged(Liquidation) FOR USD 0.10 PER SHARE (XYZ, XYZ INC, US0000000001)':
        'corporate-action-not-imported',
      // Words in the company name do not count.
      'MRGR(US0000000004) CUSIP/ISIN Change to (US0000000005) (MRGR, MERGER RIGHTS FUND, US0000000004)':
        'corporate-action-not-imported',
    };
    for (const [description, code] of Object.entries(cases)) {
      const warnings = corporateAction(description);
      assert.deepEqual(
        warnings.map((w) => [w.code, w.kind, w.rowCount]),
        [
          [code, 'parse-failure', 1],
          ['corporate-action-row', 'parse-failure', 0],
        ],
        description,
      );
      assert.equal(warnings[1]?.params?.['description'], description);
    }
  });

  void it('says that a merger is missing and how to enter a buyout', () => {
    const [warning] = corporateAction(
      'TWTR(US90184L1026) Merged(Acquisition) FOR USD 54.20 PER SHARE (TWTR, TWITTER INC, US90184L1026)',
    );
    assert.ok(warning);
    const text = describeImportWarning({ warning });
    assert.match(text, /not in the result\. Enter a cash buyout as a sale\./);
    assert.equal(warning.message, text);
    assert.equal(importWarningDocsPath({ warning }), '/docs/ibkr');
  });

  void it('recognises securities lending by section and by description', () => {
    assert.equal(
      skippedRowCodeOf({
        section: 'Interest',
        kind: 'known-unsupported',
        description: 'USD IBKR Managed Securities (SYEP) Interest for Jan-2026',
      }),
      'securities-lending',
    );
    assert.equal(
      skippedRowCodeOf({
        section:
          'Stock Yield Enhancement Program Securities Lent Interest Details',
      }),
      'securities-lending',
    );
    assert.equal(
      skippedRowCodeOf({
        section: 'Interest',
        kind: 'known-unsupported',
        description: 'USD Debit Interest for Jan-2026',
      }),
      undefined,
    );
  });

  void it('counts trades in other instruments per type', () => {
    const row = skipped({ section: 'Trades', kind: 'known-unsupported' });
    const warnings = deriveImportWarnings({
      skippedRows: [
        { ...row, assetCategory: 'Forex' },
        { ...row, assetCategory: 'Forex' },
        { ...row, assetCategory: 'Bonds' },
      ],
    });
    assert.deepEqual(
      warnings.map((w) => [w.params?.['category'], w.rowCount]),
      [
        ['Forex', 2],
        ['Bonds', 1],
      ],
    );
    assert.equal(
      warnings[0]?.message,
      'Trades: rows of type "Forex" skipped: 2. They are not in the result.',
    );
  });

  void it('keeps code and params when merging, and sums per code', () => {
    const spinOff = corporateAction('GE(US3696043013) Spinoff 1 for 4');
    const merger = corporateAction('XYZ(US0000000001) Merged(Acquisition)');
    const merged = mergeImportWarnings({
      warnings: [...spinOff, ...merger, ...spinOff],
    });
    assert.deepEqual(
      merged.map((w) => [w.code, w.rowCount]),
      [
        ['spin-off', 2],
        ['corporate-action-row', 0],
        ['merger-not-imported', 1],
        ['corporate-action-row', 0],
      ],
    );
    assert.deepEqual(mergeImportWarnings({ warnings: merged }), merged);
  });

  void it('translates on display and stores English', () => {
    overwriteGetLocale(() => 'pl');
    const [warning] = corporateAction('GE(US3696043013) Spinoff 1 for 4');
    assert.ok(warning);
    assert.match(warning.message, /spin-off rows not imported: 1/);
    assert.match(warning.message, /as the settlement date too\./);
    assert.match(
      describeImportWarning({ warning }),
      /wydzielenia spółki \(spin-off\): 1/,
    );
  });

  void it('translates warnings stored before codes existed', () => {
    overwriteGetLocale(() => 'uk');
    const old: ImportWarning = {
      section: 'Interest',
      kind: 'known-unsupported',
      rowCount: 14,
      message: 'Interest: 14 rows skipped (section not yet supported)',
    };
    assert.equal(
      describeImportWarning({ warning: old }),
      'Interest: пропущено 14 рядків (секція ще не підтримується)',
    );
    assert.match(
      describeImportWarning({ warning: { ...old, section: 'Transfers' } }),
      /переведень акцій: 14/,
    );
  });

  void it('has a text for every note a parser can add', () => {
    const notes: [string, ImportWarning['params'], RegExp][] = [
      ['account-attributed', { accounts: 2, rows: 5 }, /account: 5\..* 2 acc/],
      ['adr-country-assumed', { symbol: 'BP', country: 'US' }, /BP.*US was/],
      ['adr-country-conflict', { symbol: 'BP', countries: 'GB, US' }, /GB, US/],
      ['broker-entity-unknown', { entity: 'IBKR X' }, /"IBKR X"/],
      ['carry-in-year-assumed', { year: 2025 }, /end of 2025/],
      ['carry-in-year-unknown', { count: 3 }, /unknown: 3\./],
      ['columns-missing', { columns: 'Proceeds' }, /columns: Proceeds/],
      ['continuation-row', { line: 7 }, /line 7/],
      ['corporate-action-row', { description: 'ABC' }, /ABC/],
      ['fields-missing', { fields: 'Grant Date' }, /Grant Date/],
      ['return-of-capital-dividend', { symbol: 'O' }, /O: .*19%/],
      ['row-unreadable', { symbol: 'AAPL', fields: 'Proceeds' }, /AAPL/],
      ['schwab-action', { action: 'Dividend' }, /"Dividend"/],
      [
        'sell-to-cover',
        { symbol: 'XYZ', date: '2025-03-15', shares: 12 },
        /XYZ, vest 15\/03\/2025: 12 shares/,
      ],
    ];
    for (const [code, params, expected] of notes) {
      const text = describeImportWarning({
        warning: {
          section: 'S',
          kind: 'known-unsupported',
          rowCount: 0,
          message: 'stored text',
          code,
          params,
        },
      });
      assert.match(text, expected, code);
      assert.ok(!text.includes('—'), `${code}: a parameter is missing`);
    }
  });

  void it('falls back to the stored text for a code from another version', () => {
    const warning: ImportWarning = {
      section: 'S',
      kind: 'known-unsupported',
      rowCount: 1,
      message: 'text from the future',
      code: 'from-the-future',
    };
    assert.equal(describeImportWarning({ warning }), 'text from the future');
    assert.deepEqual(mergeImportWarnings({ warnings: [warning] }), [warning]);
    assert.equal(importWarningDocsPath({ warning }), undefined);
  });
});
