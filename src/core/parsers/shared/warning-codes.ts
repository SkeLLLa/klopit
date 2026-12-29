import type { SkippedRow, WarningParams } from '../../types.js';

/**
 * Codes of import warnings. They are stored with the session and translated on
 * display, so never rename one.
 */
export type WarningCode =
  // Skipped rows, counted per code.
  | 'corporate-action-not-imported'
  | 'merger-not-imported'
  | 'return-of-capital'
  | 'rights-issue'
  | 'schwab-action'
  | 'securities-lending'
  | 'spin-off'
  | 'stock-transfer'
  | 'trades-not-stocks'
  // Notes from the parser.
  | 'account-attributed'
  | 'adr-country-assumed'
  | 'adr-country-conflict'
  | 'broker-entity-unknown'
  | 'carry-in-year-assumed'
  | 'carry-in-year-unknown'
  | 'columns-missing'
  | 'continuation-row'
  | 'corporate-action-row'
  | 'fields-missing'
  | 'return-of-capital-dividend'
  | 'row-unreadable'
  | 'sell-to-cover';

export interface CodedWarning {
  code: WarningCode;
  params?: WarningParams | undefined;
}

/**
 * IBKR lending programme rows ("IBKR Managed Securities (SYEP) Interest for
 * …").
 */
const LENDING_RE =
  /syep|stock yield enhancement|securities (?:lent|lending)|managed securities/i;

/**
 * Corporate actions the parser does not import, by the wording of the IBKR
 * description. A liquidation is worded as a merger ("Merged(Liquidation)") but
 * is not one, so it stays with the general code.
 */
const CORPORATE_ACTION_CODES: readonly [RegExp, WarningCode][] = [
  [/liquidat/i, 'corporate-action-not-imported'],
  [/spin-?\s?off/i, 'spin-off'],
  [/\brights?\b/i, 'rights-issue'],
  [/return of capital|capital (?:repayment|reduction)/i, 'return-of-capital'],
  [/merge[rd]|acqui(?:red|sition)|tender|buy-?\s?out/i, 'merger-not-imported'],
];

/** The "(SYMBOL, COMPANY NAME, ISIN)" tail, whose names must not match above. */
const INSTRUMENT_TAIL_RE = /\s\([^(),]+,.*$/;

/** Code of a skipped row that needs a more specific text than its section. */
export function skippedRowCode(args: {
  row: SkippedRow;
}): CodedWarning | undefined {
  const { section, kind, assetCategory, description = '' } = args.row;
  if (LENDING_RE.test(section)) return { code: 'securities-lending' };
  switch (section) {
    case 'Interest':
      return LENDING_RE.test(description)
        ? { code: 'securities-lending' }
        : undefined;
    case 'Transfers':
      return kind === 'known-unsupported'
        ? { code: 'stock-transfer' }
        : undefined;
    case 'Trades':
      return kind === 'known-unsupported' && assetCategory
        ? { code: 'trades-not-stocks', params: { category: assetCategory } }
        : undefined;
    case 'Corporate Actions': {
      const text = description.replace(INSTRUMENT_TAIL_RE, '');
      const match = CORPORATE_ACTION_CODES.find(([re]) => re.test(text));
      return { code: match?.[1] ?? 'corporate-action-not-imported' };
    }
    case 'Schwab':
      return kind === 'known-unsupported' && description
        ? { code: 'schwab-action', params: { action: description } }
        : undefined;
    default:
      return undefined;
  }
}
