import {
  BrokerId,
  type ParsedStatement,
  type ParseWarning,
  type RawDividend,
  type RawWithholdingTax,
  type SkippedRow,
  type Trade,
  type TradeIncentive,
  type TradeSource,
} from '../../types.js';
import {
  calendarDate,
  cleanField,
  parseCsvLine,
  parseDecimal,
} from '../shared/csv-utils.js';
import type { CodedWarning } from '../shared/warning-codes.js';
import type { CsvParserDefinition, StatementParser } from '../types.js';

function parseUsDate(value: string): Date | undefined {
  const trimmed = cleanField({ value });
  if (trimmed === '') return undefined;

  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (!match) return undefined;

  const [, month, day, year] = match;
  return calendarDate({
    year: Number(year),
    month: Number(month),
    day: Number(day),
  });
}

const MONEY_RE = /^(\()?([+-])?\$?([\d.,]+)\)?$/;

/** "$1,250.00", "-$1,250.00" or "($1,250.00)". */
function parseMoney(value: string): number | undefined {
  const match = MONEY_RE.exec(cleanField({ value }));
  if (!match) return undefined;
  const absolute = parseDecimal({ value: match[3] });
  if (absolute === undefined) return undefined;
  return match[1] || match[2] === '-' ? -absolute : absolute;
}

/** An empty fee means none; an unreadable one is not taken for 0. */
function parseFee(row: Map<string, string>): number | undefined {
  const value = row.get('FeesAndCommissions') ?? '';
  if (value === '') return 0;
  const fee = parseMoney(value);
  return fee === undefined ? undefined : Math.abs(fee);
}

interface SchwabRow {
  row: Map<string, string>;
  line: number;
  rawLine: string;
}

function formatDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}-${day}`;
}

function firstDefined(...values: (number | undefined)[]): number | undefined {
  return values.find((value) => value !== undefined);
}

class SchwabParser implements StatementParser {
  private readonly trades: Trade[] = [];
  private readonly dividends: RawDividend[] = [];
  private readonly withholdingTaxes: RawWithholdingTax[] = [];
  private readonly warnings: ParseWarning[] = [];
  private readonly skippedRows: SkippedRow[] = [];
  private readonly symbolToIsin = new Map<string, string>();
  private header: string[] | null = null;
  private pendingFields: string[] | null = null;
  private pendingRawLines: string[] = [];
  private pendingStartLine = 0;
  private lineNumber = 0;
  private year = 0;

  feed(args: { line: string }): void {
    this.lineNumber++;

    if (args.line.trim() === '') return;

    const fields = parseCsvLine({ line: args.line });
    if (fields.length === 0) return;

    if (!this.header) {
      this.header = fields.map((field) => cleanField({ value: field }));
      return;
    }

    if (this.isContinuationRow(fields)) {
      if (!this.pendingFields) {
        this.addWarning({
          section: 'Schwab',
          line: this.lineNumber,
          message: 'Found continuation row without a preceding primary row',
          code: 'continuation-row',
          params: { line: this.lineNumber },
        });
        return;
      }

      this.pendingFields = this.pendingFields.map((field, index) =>
        cleanField({ value: field }) !== '' ? field : (fields[index] ?? ''),
      );
      this.pendingRawLines.push(args.line);
      return;
    }

    if (this.pendingFields) {
      this.flushPendingRow();
    }

    this.pendingFields = fields;
    this.pendingRawLines = [args.line];
    this.pendingStartLine = this.lineNumber;
  }

  finish(): ParsedStatement {
    if (this.pendingFields) {
      this.flushPendingRow();
    }

    if (this.year === 0) {
      for (const trade of this.trades) {
        const tradeYear = trade.datetime.getFullYear();
        if (tradeYear > this.year) this.year = tradeYear;
      }
    }

    return {
      broker: 'schwab',
      year: this.year,
      trades: this.trades,
      dividends: this.dividends,
      withholdingTaxes: this.withholdingTaxes,
      corporateActions: [],
      carryInPositions: [],
      transactionFees: [],
      creditInterests: [],
      symbolToIsin: this.symbolToIsin,
      warnings: this.warnings,
      skippedRows: this.skippedRows,
    };
  }

  private isContinuationRow(fields: string[]): boolean {
    return [0, 1, 2, 3].every(
      (index) => cleanField({ value: fields[index] ?? '' }) === '',
    );
  }

  private flushPendingRow(): void {
    const fields = this.pendingFields;
    const line = this.pendingStartLine;
    const rawLine = this.pendingRawLines.join('\n');

    this.pendingFields = null;
    this.pendingStartLine = 0;

    if (!fields || !this.header) return;

    const row = new Map<string, string>();
    for (let i = 0; i < this.header.length; i++) {
      row.set(this.header[i], cleanField({ value: fields[i] ?? '' }));
    }

    const action = row.get('Action') ?? '';
    switch (action) {
      case 'Deposit':
        this.parseDeposit({ row, line, rawLine });
        break;
      case 'Lapse':
        this.parseLapse({ row, line, rawLine });
        break;
      case 'Sale':
        this.parseSale({ row, line, rawLine });
        break;
      case 'Wire Transfer':
      case 'Stock Plan Activity':
        break;
      case '':
        break;
      default:
        this.skipRow({
          kind: 'known-unsupported',
          row,
          line,
          rawLine,
          description: action,
        });
    }
  }

  private parseDeposit(args: SchwabRow): void {
    const quantity = parseMoney(args.row.get('Quantity') ?? '');
    const price = firstDefined(
      parseMoney(args.row.get('PurchasePrice') ?? ''),
      parseMoney(args.row.get('FairMarketValuePrice') ?? ''),
    );
    const fmvPerShare = firstDefined(
      parseMoney(args.row.get('PurchaseFairMarketValue') ?? ''),
      parseMoney(args.row.get('FairMarketValuePrice') ?? ''),
    );
    const datetime =
      parseUsDate(args.row.get('PurchaseDate') ?? '') ??
      parseUsDate(args.row.get('Date') ?? '');
    const symbol = args.row.get('Symbol') ?? '';

    const commission = parseFee(args.row);

    if (
      !symbol ||
      !datetime ||
      quantity === undefined ||
      price === undefined ||
      commission === undefined
    ) {
      this.reportUnreadableRow({
        ...args,
        rowLabel: 'deposit',
        cells: {
          Symbol: symbol || undefined,
          PurchaseDate: datetime,
          Quantity: quantity,
          PurchasePrice: price,
          FeesAndCommissions: commission,
        },
      });
      return;
    }

    this.pushTrade({
      symbol,
      datetime,
      quantity,
      price,
      commission,
      type: 'buy',
      source: 'espp',
      incentive: fmvPerShare === undefined ? {} : { fmvPerShare },
    });
  }

  private parseLapse(args: SchwabRow): void {
    const quantity = firstDefined(
      parseMoney(args.row.get('NetSharesDeposited') ?? ''),
      parseMoney(args.row.get('Quantity') ?? ''),
    );
    const fmvPerShare = firstDefined(
      parseMoney(args.row.get('FairMarketValuePrice') ?? ''),
      parseMoney(args.row.get('VestFairMarketValue') ?? ''),
    );
    const sharesWithheld = parseMoney(
      args.row.get('SharesSoldWithheldForTaxes') ?? '',
    );
    const datetime =
      parseUsDate(args.row.get('VestDate') ?? '') ??
      parseUsDate(args.row.get('Date') ?? '');
    const symbol = args.row.get('Symbol') ?? '';
    const commission = parseFee(args.row);

    if (
      !symbol ||
      !datetime ||
      quantity === undefined ||
      fmvPerShare === undefined ||
      commission === undefined
    ) {
      this.reportUnreadableRow({
        ...args,
        rowLabel: 'lapse',
        cells: {
          Symbol: symbol || undefined,
          VestDate: datetime,
          Quantity: quantity,
          FairMarketValuePrice: fmvPerShare,
          FeesAndCommissions: commission,
        },
      });
      return;
    }

    if (sharesWithheld !== undefined && sharesWithheld > 0) {
      this.addWarning({
        section: 'Schwab',
        line: args.line,
        kind: 'sell-to-cover',
        code: 'sell-to-cover',
        params: {
          symbol,
          date: formatDate(datetime),
          shares: sharesWithheld,
        },
        sellToCover: { symbol, date: datetime, shares: sharesWithheld },
        message: `Sell-to-cover detected for ${symbol} vest on ${formatDate(datetime)}: ${String(sharesWithheld)} shares were sold or withheld for taxes and are not imported; only the ${String(quantity)} net shares are. Check the income taxed at vest in your PIT-11.`,
      });
    }

    // RSUs cost nothing to receive: the price paid is 0 and the vest FMV is
    // kept for the "taxed at acquisition" regime.
    this.pushTrade({
      symbol,
      datetime,
      quantity,
      price: 0,
      commission,
      type: 'buy',
      source: 'rsu',
      incentive: { fmvPerShare },
    });
  }

  private parseSale(args: SchwabRow): void {
    const quantity = firstDefined(
      parseMoney(args.row.get('Quantity') ?? ''),
      parseMoney(args.row.get('Shares') ?? ''),
    );
    const commission = parseFee(args.row);
    const salePrice = parseMoney(args.row.get('SalePrice') ?? '');
    const amount = parseMoney(args.row.get('Amount') ?? '');
    const proceeds = firstDefined(
      parseMoney(args.row.get('GrossProceeds') ?? ''),
      salePrice !== undefined && quantity !== undefined
        ? salePrice * quantity
        : undefined,
      amount !== undefined && commission !== undefined
        ? Math.abs(amount) + commission
        : undefined,
    );
    const price =
      salePrice ??
      (proceeds !== undefined && quantity !== undefined && quantity !== 0
        ? proceeds / quantity
        : undefined);
    const datetime = parseUsDate(args.row.get('Date') ?? '');
    const symbol = args.row.get('Symbol') ?? '';

    if (
      !symbol ||
      !datetime ||
      quantity === undefined ||
      price === undefined ||
      proceeds === undefined ||
      commission === undefined
    ) {
      this.reportUnreadableRow({
        ...args,
        rowLabel: 'sale',
        cells: {
          Symbol: symbol || undefined,
          Date: datetime,
          Quantity: quantity,
          SalePrice: price,
          GrossProceeds: proceeds,
          FeesAndCommissions: commission,
        },
      });
      return;
    }

    this.pushTrade({
      symbol,
      datetime,
      quantity,
      price,
      proceeds,
      commission,
      type: 'sell',
    });
  }

  private pushTrade(args: {
    symbol: string;
    datetime: Date;
    quantity: number;
    price: number;
    commission: number;
    type: 'buy' | 'sell';
    proceeds?: number | undefined;
    source?: TradeSource | undefined;
    incentive?: TradeIncentive | undefined;
  }): void {
    this.trades.push({
      symbol: args.symbol,
      currency: 'USD',
      datetime: args.datetime,
      quantity: Math.abs(args.quantity),
      price: args.price,
      proceeds: Math.abs(args.proceeds ?? args.price * args.quantity),
      commission: Math.abs(args.commission),
      commissionCurrency: 'USD',
      type: args.type,
      ...(args.source ? { source: args.source } : {}),
      ...(args.incentive ? { incentive: args.incentive } : {}),
    });

    const tradeYear = args.datetime.getFullYear();
    if (tradeYear > this.year) this.year = tradeYear;
  }

  /**
   * Skips a row that lacks required values and names their columns. `cells`
   * maps column names to parsed values; the undefined ones are the problem.
   */
  private reportUnreadableRow(
    args: SchwabRow & { rowLabel: string; cells: Record<string, unknown> },
  ): void {
    const { row, line, rawLine, rowLabel, cells } = args;
    const symbol = row.get('Symbol') ?? '';
    const names = Object.keys(cells)
      .filter((name) => cells[name] === undefined)
      .join(', ');
    this.addWarning({
      section: 'Schwab',
      line,
      message: `Could not parse Schwab ${rowLabel} row for ${symbol || 'unknown symbol'}: missing or unreadable ${names}`,
      code: 'row-unreadable',
      params: { symbol: symbol || '—', fields: names },
    });
    this.skipRow({
      kind: 'parse-failure',
      row,
      line,
      rawLine,
      description: row.get('Description'),
    });
  }

  private skipRow(
    args: SchwabRow & Pick<SkippedRow, 'kind' | 'description'>,
  ): void {
    const { row } = args;
    this.skippedRows.push({
      section: 'Schwab',
      kind: args.kind,
      line: args.line,
      symbol: row.get('Symbol') || undefined,
      datetime: row.get('Date') || undefined,
      description: args.description || undefined,
      rawLine: args.rawLine,
    });
  }

  private addWarning(args: Omit<ParseWarning, 'code'> & CodedWarning): void {
    this.warnings.push(args);
  }
}

export const schwabDefinition: CsvParserDefinition = {
  kind: 'csv',
  brokerId: BrokerId.Schwab,
  brokerName: 'Charles Schwab',
  fileExtensions: ['.csv'],
  createParser(): StatementParser {
    return new SchwabParser();
  },
};
