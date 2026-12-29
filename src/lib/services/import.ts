import { getParserDefinition } from '../../core/parsers/registry.js';
import type {
  BrokerId,
  ImportWarning,
  ParsedStatement,
  SellToCoverDetail,
  SkippedRow,
} from '../../core/types.js';
import {
  db,
  type CarryInPositionRecord,
  type CorporateActionRecord,
  type CreditInterestRecord,
  type DividendRecord,
  type TradeRecord,
  type TransactionFeeRecord,
  type WithholdingTaxRecord,
} from '../db.js';
import { isCarryInCostMissing } from './carry-in.js';
import { statementImportWarnings } from './import-warnings.js';
import { symbolsMissingIncentiveRegime } from './incentive.js';
import { addImportedFile, appendImportWarnings } from './session.js';

export {
  deriveImportWarnings,
  mergeImportWarnings,
} from './import-warnings.js';

export interface ImportFileArgs {
  sessionId: string;
  brokerId: BrokerId;
  fileName: string;
  fileSize: number;
  file: File;
}

export type ImportErrorCode =
  | 'duplicate-file'
  | 'duplicate-rows'
  | 'no-rows'
  | 'session-missing';

/**
 * The file was refused and nothing was stored. Callers show their own
 * translated text for `code`.
 */
export class ImportError extends Error {
  readonly code: ImportErrorCode;
  /** What the parser had to say about the file. */
  readonly warnings: ImportWarning[];

  constructor(args: { code: ImportErrorCode; warnings: ImportWarning[] }) {
    super(`Import refused: ${args.code}`);
    this.name = 'ImportError';
    this.code = args.code;
    this.warnings = args.warnings;
  }
}

/**
 * Import a broker file into a session. Its rows, file record, broker country
 * and warnings are stored together or not at all.
 */
export async function importFile(args: ImportFileArgs): Promise<{
  broker: string;
  year: number;
  tradeCount: number;
  dividendCount: number;
  creditInterestCount: number;
  warnings: ImportWarning[];
  skippedRows: SkippedRow[];
  /** Symbols whose RSU / ESPP lots in this file have no regime yet. */
  incentiveSymbolsMissingRegime: string[];
  /** Vests where the broker sold or withheld shares for taxes. */
  sellToCover: SellToCoverDetail[];
}> {
  const definition = getParserDefinition({ brokerId: args.brokerId });
  const buffer = await args.file.arrayBuffer();
  // Before the parser, which may take over the buffer, and before the
  // transaction, which would end while waiting for the digest.
  const sha256 = await hexSha256(buffer);
  const result = await runParser({ definition, buffer });
  const warnings = statementImportWarnings({ statement: result });

  // The IBI and Schwab parsers set no year for a file they get nothing out of.
  // An IBKR statement of a year without activity has one and is fine.
  if (result.year === 0 && !hasRows(result)) {
    throw new ImportError({ code: 'no-rows', warnings });
  }

  // Parsers without per-account data (IBI, Schwab) get one default account.
  const defaultAccount = `${result.broker}:default`;

  // Store parsed trades
  const trades: TradeRecord[] = result.trades.map((t) => ({
    ...t,
    account: t.account ?? defaultAccount,
    sessionId: args.sessionId,
  }));

  // Store parsed dividends (matched with withholding taxes later)
  const dividends: DividendRecord[] = result.dividends.map((d) => ({
    ...d,
    sessionId: args.sessionId,
    withholdingTax: 0, // matched during calculation
  }));

  // Store withholding taxes
  const withholdingTaxes: WithholdingTaxRecord[] = result.withholdingTaxes.map(
    (wt) => ({
      ...wt,
      sessionId: args.sessionId,
    }),
  );

  const creditInterests: CreditInterestRecord[] = result.creditInterests.map(
    (interest) => ({
      ...interest,
      sessionId: args.sessionId,
    }),
  );

  const transactionFees: TransactionFeeRecord[] = result.transactionFees.map(
    (fee) => ({
      ...fee,
      sessionId: args.sessionId,
    }),
  );

  // Store corporate actions
  const corporateActions: CorporateActionRecord[] = result.corporateActions.map(
    (ca) => ({
      ...ca,
      account: ca.account ?? defaultAccount,
      sessionId: args.sessionId,
    }),
  );

  // Store carry-in positions. Broker statements carry no acquisition cost,
  // so mark it explicitly as missing; the Data page asks the user for it.
  const carryInPositions: CarryInPositionRecord[] = result.carryInPositions.map(
    (p) => ({
      ...p,
      costBasisSource:
        p.costBasisSource ?? (isCarryInCostMissing(p) ? 'missing' : 'user'),
      account: p.account ?? defaultAccount,
      sessionId: args.sessionId,
    }),
  );

  await db.transaction(
    'rw',
    [
      db.sessions,
      db.trades,
      db.dividends,
      db.creditInterests,
      db.withholdingTaxes,
      db.transactionFees,
      db.corporateActions,
      db.carryInPositions,
    ],
    async () => {
      // Checked here and not earlier: the session can be deleted, or the same
      // file imported in another tab, while this one is parsed.
      const session = await db.sessions.get(args.sessionId);
      if (!session) {
        throw new ImportError({ code: 'session-missing', warnings: [] });
      }
      if (session.files.some((file) => file.sha256 === sha256)) {
        throw new ImportError({ code: 'duplicate-file', warnings: [] });
      }
      // Files imported before v18 have no hash to compare, so their rows are.
      const hasUnhashedFile = session.files.some(
        (file) => file.broker === definition.brokerId && !file.sha256,
      );
      if (
        hasUnhashedFile &&
        (await holdsAllRows({ sessionId: args.sessionId, result }))
      ) {
        throw new ImportError({ code: 'duplicate-rows', warnings: [] });
      }

      await db.trades.bulkAdd(trades);
      await db.dividends.bulkAdd(dividends);
      await db.creditInterests.bulkAdd(creditInterests);
      await db.withholdingTaxes.bulkAdd(withholdingTaxes);
      await db.transactionFees.bulkAdd(transactionFees);
      await db.corporateActions.bulkAdd(corporateActions);
      await db.carryInPositions.bulkAdd(carryInPositions);

      await addImportedFile({
        sessionId: args.sessionId,
        file: {
          name: args.fileName,
          broker: definition.brokerId,
          size: args.fileSize,
          importedAt: new Date(),
          sha256,
        },
      });
      await appendImportWarnings({ sessionId: args.sessionId, warnings });
      await db.sessions.update(args.sessionId, {
        // A file with skipped rows only bumps this too: the form reports them.
        dataUpdatedAt: new Date(),
        ...(result.brokerCountry
          ? { brokerCountry: result.brokerCountry }
          : {}),
      });
    },
  );

  return {
    broker: definition.brokerName,
    year: result.year,
    tradeCount: result.trades.length,
    dividendCount: result.dividends.length,
    creditInterestCount: result.creditInterests.length,
    warnings,
    skippedRows: result.skippedRows,
    incentiveSymbolsMissingRegime: symbolsMissingIncentiveRegime(result.trades),
    sellToCover: result.warnings.flatMap((w) =>
      w.sellToCover ? [w.sellToCover] : [],
    ),
  };
}

type IncomeRows = Pick<
  ParsedStatement,
  'trades' | 'dividends' | 'withholdingTaxes' | 'creditInterests'
>;

function rowKey(
  table: string,
  date: Date,
  ...values: (string | number)[]
): string {
  return [table, date.getTime(), ...values].join('|');
}

/** One text per income row. Only fields that every parser version filled in. */
function incomeRowKeys(rows: IncomeRows): string[] {
  return [
    ...rows.trades.map((t) =>
      rowKey(
        'trade',
        t.datetime,
        t.symbol,
        t.currency,
        t.type,
        t.quantity,
        t.proceeds,
      ),
    ),
    ...rows.dividends.map((d) =>
      rowKey('dividend', d.date, d.symbol, d.currency, d.amount),
    ),
    ...rows.withholdingTaxes.map((w) =>
      rowKey('withholding', w.date, w.symbol, w.currency, w.amount),
    ),
    ...rows.creditInterests.map((i) =>
      rowKey('interest', i.date, i.currency, i.amount),
    ),
  ];
}

type OtherRows = Pick<
  ParsedStatement,
  'corporateActions' | 'carryInPositions' | 'transactionFees'
>;

/** The same for the other rows, without the fields the Data page can fill in. */
function otherRowKeys(rows: OtherRows): string[] {
  return [
    ...rows.corporateActions.map((a) =>
      rowKey('action', a.datetime, a.type, a.symbol),
    ),
    ...rows.carryInPositions.map((p) =>
      ['carry-in', p.year, p.symbol, p.quantity].join('|'),
    ),
    ...rows.transactionFees.map((f) =>
      rowKey('fee', f.datetime, f.symbol, f.currency, f.amount),
    ),
  ];
}

/**
 * Whether the session already has every income row of a parsed file; for a file
 * without income, every other row. Equal rows are counted: a file with two
 * equal fills is not covered by a session with one.
 */
async function holdsAllRows(args: {
  sessionId: string;
  result: IncomeRows & OtherRows;
}): Promise<boolean> {
  const { sessionId, result } = args;
  const incomeKeys = incomeRowKeys(result);
  if (incomeKeys.length > 0) {
    const [trades, dividends, withholdingTaxes, creditInterests] =
      await Promise.all([
        db.trades.where('sessionId').equals(sessionId).toArray(),
        db.dividends.where('sessionId').equals(sessionId).toArray(),
        db.withholdingTaxes.where('sessionId').equals(sessionId).toArray(),
        db.creditInterests.where('sessionId').equals(sessionId).toArray(),
      ]);
    return containsAll({
      wanted: incomeKeys,
      stored: incomeRowKeys({
        trades,
        dividends,
        withholdingTaxes,
        creditInterests,
      }),
    });
  }

  const otherKeys = otherRowKeys(result);
  if (otherKeys.length === 0) return false;
  const [corporateActions, carryInPositions, transactionFees] =
    await Promise.all([
      db.corporateActions.where('sessionId').equals(sessionId).toArray(),
      db.carryInPositions.where('sessionId').equals(sessionId).toArray(),
      db.transactionFees.where('sessionId').equals(sessionId).toArray(),
    ]);
  return containsAll({
    wanted: otherKeys,
    stored: otherRowKeys({
      corporateActions,
      carryInPositions,
      transactionFees,
    }),
  });
}

function containsAll(args: { wanted: string[]; stored: string[] }): boolean {
  const available = new Map<string, number>();
  for (const key of args.stored) {
    available.set(key, (available.get(key) ?? 0) + 1);
  }
  return args.wanted.every((key) => {
    const left = available.get(key) ?? 0;
    available.set(key, left - 1);
    return left > 0;
  });
}

function hasRows(statement: ParsedStatement): boolean {
  return [
    statement.trades,
    statement.dividends,
    statement.withholdingTaxes,
    statement.corporateActions,
    statement.carryInPositions,
    statement.transactionFees,
    statement.creditInterests,
  ].some((rows) => rows.length > 0);
}

async function hexSha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function runParser(args: {
  definition: ReturnType<typeof getParserDefinition>;
  buffer: ArrayBuffer;
}): Promise<ParsedStatement> {
  if (args.definition.kind === 'csv') {
    const text = new TextDecoder().decode(args.buffer);
    const parser = args.definition.createParser();
    for (const line of text.split('\n')) {
      parser.feed({ line });
    }
    return parser.finish();
  }
  return args.definition.parse({ buffer: args.buffer });
}
