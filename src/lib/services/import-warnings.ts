import {
  skippedRowCode,
  type WarningCode,
} from '../../core/parsers/shared/warning-codes.js';
import type {
  ImportWarning,
  ParsedStatement,
  ParseWarning,
  SkippedRow,
} from '../../core/types.js';

import { m } from '#lib/paraglide/messages.js';
import { formatDate } from '#lib/utils/format-date.js';

interface TextArgs {
  section: string;
  count: string;
  param: (name: string) => string;
}

/** `{ locale: 'en' }` for the stored text, `{}` for the user's language. */
interface TextOptions {
  locale?: 'en';
}

type TextFn = (args: TextArgs, options: TextOptions) => string;

// A lookup can miss: another app version may have stored the code or kind.
const TEXT_BY_CODE: Record<string, TextFn | undefined> = {
  // Skipped rows, with their count.
  'corporate-action-not-imported': m.importcheck_corporate_action,
  'merger-not-imported': m.importcheck_merger,
  'return-of-capital': m.importcheck_return_of_capital,
  'rights-issue': m.importcheck_rights_issue,
  'schwab-action': ({ section, count, param }, options) =>
    m.importcheck_schwab_action(
      { section, count, action: param('action') },
      options,
    ),
  'securities-lending': m.importcheck_lending,
  'spin-off': m.importcheck_spin_off,
  'stock-transfer': m.importcheck_stock_transfers,
  'trades-not-stocks': ({ section, count, param }, options) =>
    m.importcheck_trades_not_stocks(
      { section, count, category: param('category') },
      options,
    ),
  // Notes from the parser.
  'account-attributed': ({ param }, options) =>
    m.importcheck_account_attributed(
      { accounts: param('accounts'), rows: param('rows') },
      options,
    ),
  'adr-country-assumed': ({ param }, options) =>
    m.importcheck_adr_country_assumed(
      { symbol: param('symbol'), country: param('country') },
      options,
    ),
  'adr-country-conflict': ({ param }, options) =>
    m.importcheck_adr_country_conflict(
      { symbol: param('symbol'), countries: param('countries') },
      options,
    ),
  'broker-entity-unknown': ({ param }, options) =>
    m.importcheck_broker_entity_unknown({ entity: param('entity') }, options),
  'carry-in-year-assumed': ({ param }, options) =>
    m.importcheck_carry_in_year_assumed({ year: param('year') }, options),
  'carry-in-year-unknown': ({ param }, options) =>
    m.importcheck_carry_in_year_unknown({ count: param('count') }, options),
  'columns-missing': ({ section, param }, options) =>
    m.importcheck_columns_missing(
      { section, columns: param('columns') },
      options,
    ),
  'continuation-row': ({ section, param }, options) =>
    m.importcheck_continuation_row({ section, line: param('line') }, options),
  'corporate-action-row': ({ param }, options) =>
    m.importcheck_corporate_action_row(
      { description: param('description') },
      options,
    ),
  'fields-missing': ({ section, param }, options) =>
    m.importcheck_fields_missing({ section, fields: param('fields') }, options),
  'return-of-capital-dividend': ({ param }, options) =>
    m.importcheck_return_of_capital_dividend(
      { symbol: param('symbol') },
      options,
    ),
  'row-unreadable': ({ section, param }, options) =>
    m.importcheck_row_unreadable(
      { section, symbol: param('symbol'), fields: param('fields') },
      options,
    ),
  'sell-to-cover': ({ param }, options) =>
    m.importcheck_sell_to_cover(
      {
        symbol: param('symbol'),
        date: formatDate(param('date')),
        shares: param('shares'),
      },
      options,
    ),
} satisfies Record<WarningCode, TextFn>;

const TEXT_BY_KIND: Record<string, TextFn | undefined> = {
  'known-unsupported': m.parse_warning_known_unsupported,
  'unknown': m.parse_warning_unknown,
  'parse-failure': m.parse_warning_parse_failure,
} satisfies Record<SkippedRow['kind'], TextFn>;

/** Notes about rows or files that could not be read. */
const FAILURE_CODES: ReadonlySet<string> = new Set<WarningCode>([
  'columns-missing',
  'continuation-row',
  'corporate-action-row',
  'fields-missing',
  'row-unreadable',
]);

/** Events explained on the docs page, because they need manual work. */
const DOCUMENTED_CODES: ReadonlySet<string> = new Set<WarningCode>([
  'merger-not-imported',
  'return-of-capital',
  'return-of-capital-dividend',
  'rights-issue',
  'securities-lending',
  'spin-off',
]);

type WarningContent = Omit<ImportWarning, 'message'>;

function warningText(
  warning: WarningContent,
  options: TextOptions,
): string | undefined {
  const { section, kind, rowCount, code, params } = warning;
  const text = code === undefined ? TEXT_BY_KIND[kind] : TEXT_BY_CODE[code];
  return text?.(
    {
      section,
      count: String(rowCount),
      param: (name) => String(params?.[name] ?? '—'),
    },
    options,
  );
}

/**
 * Text of an import warning in the user's language. Warnings stored before
 * codes existed are translated by their kind; one that is not known here keeps
 * its stored English text.
 */
export function describeImportWarning(args: {
  warning: ImportWarning;
}): string {
  const warning = withLegacyCode(args.warning);
  return warningText(warning, {}) ?? args.warning.message;
}

/** Docs page about the event a warning is about, as an unlocalized path. */
export function importWarningDocsPath(args: {
  warning: ImportWarning;
}): string | undefined {
  return DOCUMENTED_CODES.has(args.warning.code ?? '')
    ? '/docs/ibkr'
    : undefined;
}

/**
 * Every warning of a parsed statement: skipped rows grouped with their count,
 * then the parser's notes. A note has `rowCount` 0, so the sum over the list is
 * the number of rows skipped.
 */
export function statementImportWarnings(args: {
  statement: Pick<ParsedStatement, 'skippedRows' | 'warnings'>;
}): ImportWarning[] {
  const { skippedRows, warnings } = args.statement;
  return mergeImportWarnings({
    warnings: [
      ...deriveImportWarnings({ skippedRows }),
      ...warnings.map((warning) => noteToImportWarning(warning)),
    ],
  });
}

function noteToImportWarning(warning: ParseWarning): ImportWarning {
  const { section, message, code, params } = warning;
  return {
    section,
    kind: FAILURE_CODES.has(code ?? '') ? 'parse-failure' : 'known-unsupported',
    rowCount: 0,
    message,
    code,
    params,
  };
}

export function deriveImportWarnings(args: {
  skippedRows: SkippedRow[];
}): ImportWarning[] {
  return mergeImportWarnings({
    warnings: args.skippedRows.map((row) => ({
      section: row.section,
      kind: row.kind,
      rowCount: 1,
      message: '',
      ...skippedRowCode({ row }),
    })),
  });
}

/**
 * Collapses warnings about the same thing (section, kind, code and params) by
 * summing rowCount and writing the English message anew. Used when a second
 * file adds warnings to a session, and on read, since older data can contain
 * duplicates.
 */
export function mergeImportWarnings(args: {
  warnings: readonly ImportWarning[];
}): ImportWarning[] {
  const groups = new Map<string, ImportWarning>();

  for (const stored of args.warnings) {
    const warning = withLegacyCode(stored);
    const { section, kind, code, params } = warning;
    // A note without a code is known by its text alone.
    const text = isNote(warning) && code === undefined ? warning.message : '';
    const key = JSON.stringify([section, kind, code, params, text]);
    const current = groups.get(key);
    groups.set(key, {
      ...warning,
      rowCount: (current?.rowCount ?? 0) + warning.rowCount,
    });
  }

  return [...groups.values()]
    .toSorted(
      (a, b) =>
        a.section.localeCompare(b.section) || a.kind.localeCompare(b.kind),
    )
    .map((warning) =>
      isNote(warning)
        ? warning
        : {
            ...warning,
            message: warningText(warning, { locale: 'en' }) ?? warning.message,
          },
    );
}

/**
 * The stored warnings that `shownRows` do not list one by one: notes, and rows
 * skipped before the last page reload.
 */
export function warningsBeyondRows(args: {
  warnings: readonly ImportWarning[];
  shownRows: SkippedRow[];
}): ImportWarning[] {
  const stored = mergeImportWarnings(args);
  const shown = deriveImportWarnings({ skippedRows: args.shownRows });
  return [
    ...mergeImportWarnings({
      warnings: [
        ...stored.filter((warning) => !isNote(warning)),
        ...shown.map((w) => ({ ...w, rowCount: -w.rowCount })),
      ],
    }).filter((warning) => warning.rowCount > 0),
    ...stored.filter(isNote),
  ];
}

function isNote(warning: ImportWarning): boolean {
  return warning.rowCount === 0;
}

/** Skipped stock transfers were told apart by their section before codes. */
function withLegacyCode(warning: ImportWarning): ImportWarning {
  return warning.code === undefined &&
    warning.section === 'Transfers' &&
    warning.kind === 'known-unsupported'
    ? { ...warning, code: 'stock-transfer' satisfies WarningCode }
    : warning;
}
