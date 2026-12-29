import type {
  BoundarySales,
  CorporateAction,
  DividendCreditCap,
  LossDeductionMethod,
  MergerTreatment,
  OtherCost,
  ShortBorrowFees,
  Trade,
  TradeDateBasis,
  WithholdingPurpose,
} from '../../core/types.js';
import { sessionV18Changes, staleSessionChanges } from '../db-migrations.js';
import { DERIVED_TABLES, INPUT_TABLES } from '../db-tables.js';
import { db, type KlopitDB, type SessionRecord } from '../db.js';

export const BACKUP_FORMAT = 'klopit-backup';

/**
 * Format 2 writes dates as local wall-clock time, because the app stores a
 * broker's calendar date as local midnight: an instant restored in another time
 * zone could move income to another day or tax year. Real points in time (see
 * `INSTANT_FIELDS`) stay instants. Format 1 wrote only instants.
 */
export const BACKUP_FORMAT_VERSION = 2;
const LEGACY_FORMAT_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  app: { version: string };
  tables: Record<string, unknown[]>;
  /**
   * Set by `parseBackup`, never written: a format 1 file, whose dates are only
   * right in the time zone where it was made.
   */
  legacyTimeZone?: boolean | undefined;
  /**
   * Set by `parseBackup`, never written: rows left out because their session is
   * not in the file.
   */
  orphanRowCount?: number | undefined;
}

export interface ImportBackupResult {
  legacyTimeZone: boolean;
  orphanRowCount: number;
}

export type BackupErrorCode =
  | 'corrupt'
  | 'format'
  | 'formatVersion'
  | 'schemaNewer'
  | 'schemaOlder'
  | 'tooLarge'
  | 'invalid'
  | 'exportInvalid';

/**
 * Export or import failure with a stable code so the UI can show a localized
 * message.
 */
export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

/** Largest backup file the app will read. */
export const BACKUP_MAX_BYTES = 100 * 1024 * 1024;

/** Oldest database schema a backup can come from (backups start at v16). */
export const BACKUP_MIN_SCHEMA_VERSION = 16;

type BackupTables = Record<string, unknown[]>;

/**
 * Upgrades backup tables written at version N-1 to version N, keyed by the
 * target version N. Every database version bump must add an entry here (an
 * identity function when row shapes did not change), so older backups stay
 * restorable. `test/backup.test.ts` fails when an entry is missing.
 */
export const BACKUP_MIGRATIONS: Partial<
  Record<number, (tables: BackupTables) => BackupTables>
> = {
  // v17 changes no row shape (calculation-only bump).
  17: (tables) => tables,
  // v18 sets the calculation options and adds an empty `otherCosts`.
  18: (tables) => {
    const now = new Date();
    return {
      ...tables,
      sessions: (tables['sessions'] ?? []).map((row) =>
        isRecord(row)
          ? { ...row, ...sessionV18Changes({ session: row, now }) }
          : row,
      ),
      otherCosts: [],
    };
  },
};

/** Schema version that introduced a table; older backups do not have it. */
const TABLE_SINCE: Partial<Record<(typeof INPUT_TABLES)[number], number>> = {
  otherCosts: 18,
};

/**
 * Timestamps of the app itself. As wall-clock time, `calculatedAt` could land
 * in the future in another time zone and hide that the session is stale.
 */
const INSTANT_FIELDS: ReadonlySet<string> = new Set([
  'createdAt',
  'updatedAt',
  'dataUpdatedAt',
  'calculatedAt',
  'importedAt',
]);

/** An instant: every date of format 1, `INSTANT_FIELDS` in format 2. */
const DATE_TAG = '$date';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Local wall-clock time, without a zone (format 2). */
const LOCAL_TAG = '$local';
const LOCAL_DATE =
  /^(\d{4,6})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/;

const pad = (n: number, length = 2): string => String(n).padStart(length, '0');

function formatLocal(d: Date): string {
  const day = `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return `${day}T${time}.${pad(d.getMilliseconds(), 3)}`;
}

/**
 * Reads wall-clock time in the current time zone; `undefined` when it is not a
 * calendar date. A time skipped by a clock change here moves forward by the
 * skipped hour, as `Date` does.
 */
function parseLocal(text: string): Date | undefined {
  const match = LOCAL_DATE.exec(text);
  if (!match) return undefined;
  const [year, month, day, hour, minute, second, ms] = match
    .slice(1)
    .map(Number);
  // Checked in UTC, which has no skipped hours, so only real rollovers fail.
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, day);
  if (utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    return undefined;
  }
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  // Not `new Date(year, ...)`, which maps years 0-99 to 1900-1999. The day and
  // the time are set in one step each from a valid noon.
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(year, month - 1, day);
  date.setHours(hour, minute, second, ms);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Dates are stored as `{"$local": "<local time>"}` or `{"$date": "<ISO>"}`. */
function encodeDates(this: Record<string, unknown>, key: string, v: unknown) {
  const raw = this[key];
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      throw new BackupError('invalid', `Field "${key}" holds an invalid date.`);
    }
    return INSTANT_FIELDS.has(key)
      ? { [DATE_TAG]: raw.toISOString() }
      : { [LOCAL_TAG]: formatLocal(raw) };
  }
  return v;
}

/** Revives single-key `$date` / `$local` objects; a malformed one is an error. */
function reviveDates(_key: string, v: unknown): unknown {
  if (!isRecord(v) || Object.keys(v).length !== 1) return v;
  let date: Date | undefined;
  if (DATE_TAG in v) {
    const iso = v[DATE_TAG];
    if (typeof iso === 'string' && ISO_DATE.test(iso)) date = new Date(iso);
  } else if (LOCAL_TAG in v) {
    const local = v[LOCAL_TAG];
    if (typeof local === 'string') date = parseLocal(local);
  } else {
    return v;
  }
  if (date === undefined || Number.isNaN(date.getTime())) {
    throw new BackupError('invalid', 'The backup contains an invalid date.');
  }
  return date;
}

/** Splits off rows whose session is not among `sessions`. */
function dropOrphans(tables: BackupTables): {
  tables: BackupTables;
  orphanRowCount: number;
} {
  const sessionIds = new Set(
    (tables['sessions'] ?? []).map((row) =>
      isRecord(row) ? row['id'] : undefined,
    ),
  );
  let orphanRowCount = 0;
  const kept: BackupTables = {};
  for (const [name, rows] of Object.entries(tables)) {
    kept[name] =
      name === 'sessions'
        ? rows
        : rows.filter((row) => {
            // Not an object: left for the validation to reject.
            if (!isRecord(row)) return true;
            const owner = row['sessionId'];
            const owned = typeof owner === 'string' && sessionIds.has(owner);
            if (!owned) orphanRowCount += 1;
            return owned;
          });
  }
  return { tables: kept, orphanRowCount };
}

/**
 * Serialize every input table (derived tables are recomputed on import). Rows
 * left behind by a deleted session are skipped. Throws a `BackupError` when the
 * result could not be imported again, so the user learns it now and not when
 * the backup is needed.
 */
export async function exportBackup(args: {
  appVersion: string;
  database?: KlopitDB | undefined;
}): Promise<string> {
  const database = args.database ?? db;
  const tables: BackupTables = {};
  await database.transaction(
    'r',
    INPUT_TABLES.map((name) => database.table(name)),
    async () => {
      await Promise.all(
        INPUT_TABLES.map(async (name) => {
          tables[name] = await database.table(name).toArray();
        }),
      );
    },
  );
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: database.verno,
    exportedAt: new Date().toISOString(),
    app: { version: args.appVersion },
    tables: dropOrphans(tables).tables,
  };
  try {
    const text = JSON.stringify(file, encodeDates);
    parseBackup(text, database.verno);
    return text;
  } catch (e) {
    // The stored data is at fault here, not a backup file.
    throw e instanceof BackupError && e.code === 'invalid'
      ? new BackupError('exportInvalid', e.message)
      : e;
  }
}

/**
 * Known values of a string union. Keyed by the union, so a value added to the
 * type later cannot be forgotten here (its backups would not restore).
 */
type EnumValues<T extends string = string> = Record<T, true>;

interface FieldList {
  req?: string[] | undefined;
  opt?: string[] | undefined;
}

/**
 * Required (`req`) and optional (`opt`) fields by type, and fields with a fixed
 * set of values, per table.
 */
interface RowSpec {
  dates?: FieldList;
  numbers?: FieldList;
  strings?: FieldList;
  booleans?: FieldList;
  enums?: {
    req?: Record<string, EnumValues> | undefined;
    opt?: Record<string, EnumValues> | undefined;
  };
}

const ROW_SPECS: Record<(typeof INPUT_TABLES)[number], RowSpec> = {
  sessions: {
    dates: {
      req: ['createdAt', 'updatedAt'],
      opt: ['residencyStartDate', 'dataUpdatedAt', 'calculatedAt'],
    },
    numbers: { req: ['year'], opt: ['refundCreditClaimedPln'] },
    strings: { opt: ['oppKrs', 'oppDetails', 'brokerCountry'] },
    booleans: {
      opt: [
        'oppConsent',
        'includeAllInPitZg',
        'showDividendsInPitZg',
        'reduceAdrFeesFromDividends',
        'useSettlementDateForTradeRates',
        'schwabFmvNoticeDismissed',
        'perAccountFifoNoticePending',
        'rulesNoticePending',
      ],
    },
    enums: {
      req: {
        status: {
          draft: true,
          calculated: true,
        } satisfies EnumValues<SessionRecord['status']>,
      },
      opt: {
        tradeDateBasis: {
          'settlement': true,
          'trade': true,
          'settlement-rate-only': true,
        } satisfies EnumValues<TradeDateBasis>,
        dividendCreditCap: {
          treaty: true,
          domestic19: true,
        } satisfies EnumValues<DividendCreditCap>,
        shortBorrowFees: {
          deduct: true,
          exclude: true,
        } satisfies EnumValues<ShortBorrowFees>,
        boundarySales: {
          'previous-year': true,
          'this-year': true,
        } satisfies EnumValues<BoundarySales>,
      },
    },
  },
  trades: {
    dates: { req: ['datetime'], opt: ['foreignTaxDate', 'settlementDate'] },
    numbers: {
      req: ['quantity', 'price', 'proceeds', 'commission'],
      opt: ['foreignTax'],
    },
    strings: {
      req: ['symbol', 'currency', 'commissionCurrency'],
      opt: ['isin', 'account', 'lotId', 'plan'],
    },
    enums: {
      req: {
        type: { buy: true, sell: true } satisfies EnumValues<Trade['type']>,
      },
    },
  },
  dividends: {
    dates: { req: ['date'] },
    numbers: { req: ['amount'] },
    strings: { req: ['symbol', 'currency'], opt: ['isin', 'adrCountry'] },
    booleans: { opt: ['isAdr'] },
  },
  withholdingTaxes: {
    dates: { req: ['date'] },
    numbers: { req: ['amount'], opt: ['dividendId'] },
    strings: { req: ['symbol', 'currency'], opt: ['isin', 'taxCountry'] },
    enums: {
      opt: {
        purpose: {
          dividend: true,
          sale: true,
        } satisfies EnumValues<WithholdingPurpose>,
      },
    },
  },
  carryInPositions: {
    dates: { opt: ['acquisitionDate'] },
    numbers: { req: ['quantity', 'year'], opt: ['costBasis', 'costBasisPln'] },
    strings: { req: ['symbol'], opt: ['isin', 'currency', 'account'] },
  },
  transactionFees: {
    dates: { req: ['datetime'] },
    numbers: { req: ['amount'] },
    strings: {
      req: ['symbol', 'currency', 'description'],
      opt: ['isin', 'account'],
    },
  },
  creditInterests: {
    dates: { req: ['date'] },
    numbers: { req: ['amount'] },
    strings: { req: ['currency', 'description'] },
  },
  corporateActions: {
    dates: { req: ['datetime'] },
    // A ratio of 0 is let through: older versions stored it for a cleared field,
    // and one such row must not make the user's whole backup unusable.
    numbers: {
      req: ['numerator', 'denominator'],
      opt: [
        'quantity',
        'conversionRatio',
        'cashPerShare',
        'cashTotalProceeds',
        'newSharesValue',
      ],
    },
    strings: {
      req: ['symbol'],
      opt: [
        'isin',
        'account',
        'fromAccount',
        'toAccount',
        'targetSymbol',
        'targetIsin',
        'cashCurrency',
      ],
    },
    enums: {
      req: {
        type: {
          'stock-split': true,
          'merger': true,
          'transfer': true,
        } satisfies EnumValues<CorporateAction['type']>,
      },
      opt: {
        mergerTreatment: {
          neutral: true,
          taxable: true,
        } satisfies EnumValues<MergerTreatment>,
      },
    },
  },
  priorLosses: {
    numbers: { req: ['year', 'totalLossPln', 'alreadyDeductedPln'] },
    booleans: { opt: ['oneOffUsed'] },
    enums: {
      opt: {
        method: {
          'half': true,
          'one-off': true,
        } satisfies EnumValues<LossDeductionMethod>,
      },
    },
  },
  symbolCountryOverrides: { strings: { req: ['symbol', 'country'] } },
  otherCosts: {
    dates: { req: ['date'] },
    numbers: { req: ['amount'] },
    strings: { req: ['currency'], opt: ['note'] },
    enums: {
      req: {
        kind: {
          'margin-interest': true,
          'account-fee': true,
          'market-data': true,
        } satisfies EnumValues<OtherCost['kind']>,
      },
    },
  },
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

const isFiniteNumber = (v: unknown): boolean =>
  typeof v === 'number' && Number.isFinite(v);
const isDate = (v: unknown): boolean =>
  v instanceof Date && !Number.isNaN(v.getTime());
const isString = (v: unknown): boolean => typeof v === 'string';
const isBoolean = (v: unknown): boolean => typeof v === 'boolean';

/**
 * Optional field that is absent. JSON turns NaN (a cleared number input) into
 * `null`; it is removed, because the app only expects `undefined`.
 */
function isAbsent(row: Record<string, unknown>, field: string): boolean {
  if (row[field] === null) delete row[field];
  return row[field] === undefined;
}

function checkFields(
  table: string,
  row: Record<string, unknown>,
  fields: FieldList | undefined,
  ok: (v: unknown) => boolean,
  kind: string,
): void {
  for (const field of fields?.req ?? []) {
    if (!ok(row[field])) {
      throw new BackupError(
        'invalid',
        `Table "${table}": field "${field}" must be a valid ${kind}.`,
      );
    }
  }
  for (const field of fields?.opt ?? []) {
    if (!isAbsent(row, field) && !ok(row[field])) {
      throw new BackupError(
        'invalid',
        `Table "${table}": field "${field}" must be a valid ${kind}.`,
      );
    }
  }
}

function checkEnums(
  table: string,
  row: Record<string, unknown>,
  enums: RowSpec['enums'],
): void {
  const check = (
    fields: Record<string, EnumValues> | undefined,
    required: boolean,
  ) => {
    for (const [field, values] of Object.entries(fields ?? {})) {
      if (!required && isAbsent(row, field)) continue;
      const v = row[field];
      if (typeof v !== 'string' || !Object.hasOwn(values, v)) {
        throw new BackupError(
          'invalid',
          `Table "${table}": field "${field}" has an unknown value.`,
        );
      }
    }
  };
  check(enums?.req, true);
  check(enums?.opt, false);
}

function isImportedFile(v: unknown): boolean {
  return (
    isRecord(v) &&
    typeof v['name'] === 'string' &&
    typeof v['broker'] === 'string' &&
    isFiniteNumber(v['size']) &&
    isDate(v['importedAt']) &&
    (v['sha256'] === undefined || typeof v['sha256'] === 'string')
  );
}

function isImportWarning(v: unknown): boolean {
  return (
    isRecord(v) &&
    typeof v['section'] === 'string' &&
    typeof v['kind'] === 'string' &&
    typeof v['message'] === 'string' &&
    isFiniteNumber(v['rowCount'])
  );
}

/**
 * Row keys are generated by IndexedDB. A huge one would use up the table's key
 * generator, which not even clearing the table resets, and block every later
 * insert.
 */
const MAX_ROW_ID = 2 ** 31;
const isRowId = (v: unknown): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 && v < MAX_ROW_ID;

function validateRows(tables: BackupTables): void {
  const sessionIds = new Set<string>();
  for (const name of INPUT_TABLES) {
    const rows = tables[name];
    if (!Array.isArray(rows)) {
      throw new BackupError(
        'invalid',
        `The backup table "${name}" is missing.`,
      );
    }
    for (const row of rows) {
      if (!isRecord(row)) {
        throw new BackupError(
          'invalid',
          `The backup table "${name}" is invalid.`,
        );
      }
      const spec = ROW_SPECS[name];
      checkFields(name, row, spec.dates, isDate, 'date');
      checkFields(name, row, spec.numbers, isFiniteNumber, 'number');
      checkFields(name, row, spec.strings, isString, 'text');
      checkFields(name, row, spec.booleans, isBoolean, 'true / false value');
      checkEnums(name, row, spec.enums);
      if (
        name !== 'sessions' &&
        row['id'] !== undefined &&
        !isRowId(row['id'])
      ) {
        throw new BackupError(
          'invalid',
          `Table "${name}": field "id" is not a valid row number.`,
        );
      }
      if (name === 'otherCosts' && Number(row['amount']) < 0) {
        throw new BackupError(
          'invalid',
          'Table "otherCosts": field "amount" must be >= 0.',
        );
      }
      if (name === 'trades') {
        const foreignTax = row['foreignTax'];
        if (typeof foreignTax === 'number' && foreignTax < 0) {
          throw new BackupError(
            'invalid',
            'Table "trades": field "foreignTax" must be >= 0.',
          );
        }
        if (
          (typeof foreignTax === 'number' && foreignTax > 0) ||
          row['foreignTaxDate'] !== undefined
        ) {
          if (row['type'] !== 'sell') {
            throw new BackupError(
              'invalid',
              'Table "trades": foreign tax is allowed on sells only.',
            );
          }
        }
      }
      if (name === 'sessions') {
        if (typeof row['id'] !== 'string' || row['id'] === '') {
          throw new BackupError('invalid', 'A session has no string id.');
        }
        if (sessionIds.has(row['id'])) {
          throw new BackupError(
            'invalid',
            `Duplicate session id "${row['id']}".`,
          );
        }
        sessionIds.add(row['id']);
        const files = row['files'];
        if (!Array.isArray(files) || !files.every(isImportedFile)) {
          throw new BackupError(
            'invalid',
            'Table "sessions": field "files" must be a list of imported files.',
          );
        }
        if (!isAbsent(row, 'importWarnings')) {
          const warnings = row['importWarnings'];
          if (!Array.isArray(warnings) || !warnings.every(isImportWarning)) {
            throw new BackupError(
              'invalid',
              'Table "sessions": field "importWarnings" must be a list of warnings.',
            );
          }
        }
      }
    }
  }
  dropDanglingDividendLinks(tables);
}

/**
 * A withholding row's `dividendId` must point to a dividend of the same session
 * in the backup. Otherwise the link is dropped (the row imports as a
 * free-standing withholding, so the credit is kept and a later dividend can
 * never adopt a stale id).
 */
function dropDanglingDividendLinks(tables: BackupTables): void {
  const dividendSession = new Map<number, unknown>();
  for (const row of tables['dividends'] ?? []) {
    if (isRecord(row) && typeof row['id'] === 'number') {
      dividendSession.set(row['id'], row['sessionId']);
    }
  }
  for (const row of tables['withholdingTaxes'] ?? []) {
    if (!isRecord(row) || row['dividendId'] === undefined) continue;
    const id = row['dividendId'];
    if (
      typeof id !== 'number' ||
      dividendSession.get(id) !== row['sessionId']
    ) {
      delete row['dividendId'];
    }
  }
}

/**
 * Parse and validate backup text without touching the database. Backups from
 * older (supported) schemas are migrated to `schemaVersion`. Rows whose session
 * is not in the file are dropped and counted: older exports contained rows left
 * behind by deleted sessions, and one must not block the whole restore. A file
 * with rows but none of their sessions is rejected: importing it would only
 * erase the current data.
 */
export function parseBackup(text: string, schemaVersion: number): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text, reviveDates);
  } catch (e) {
    if (e instanceof BackupError) throw e;
    throw new BackupError('corrupt', 'The file is not valid JSON.');
  }
  if (!isRecord(data) || data['format'] !== BACKUP_FORMAT) {
    throw new BackupError('format', 'This is not a kloPIT backup file.');
  }
  const formatVersion = data['formatVersion'];
  if (
    formatVersion !== BACKUP_FORMAT_VERSION &&
    formatVersion !== LEGACY_FORMAT_VERSION
  ) {
    throw new BackupError(
      'formatVersion',
      `Unsupported backup format version: ${String(formatVersion)}.`,
    );
  }
  const fileVersion = data['schemaVersion'];
  if (typeof fileVersion !== 'number' || !Number.isInteger(fileVersion)) {
    throw new BackupError('invalid', 'The backup has no database version.');
  }
  if (fileVersion > schemaVersion) {
    throw new BackupError(
      'schemaNewer',
      `The backup comes from a newer version of kloPIT (database v${fileVersion}, this app is v${schemaVersion}). Update the app and try again.`,
    );
  }
  if (fileVersion < BACKUP_MIN_SCHEMA_VERSION) {
    throw new BackupError(
      'schemaOlder',
      `The backup comes from a version of kloPIT that is too old (database v${fileVersion}, oldest supported is v${BACKUP_MIN_SCHEMA_VERSION}).`,
    );
  }
  const raw = data['tables'];
  if (!isRecord(raw)) {
    throw new BackupError('invalid', 'The backup has no data tables.');
  }
  let tables: BackupTables = {};
  for (const name of INPUT_TABLES) {
    // Added by its migration below.
    if (fileVersion < (TABLE_SINCE[name] ?? 0)) continue;
    const rows = raw[name];
    if (!Array.isArray(rows)) {
      throw new BackupError(
        'invalid',
        `The backup table "${name}" is invalid.`,
      );
    }
    tables[name] = rows;
  }
  for (let v = fileVersion + 1; v <= schemaVersion; v++) {
    const migrate = BACKUP_MIGRATIONS[v];
    if (!migrate) {
      throw new BackupError(
        'schemaOlder',
        `No backup migration to database v${v}.`,
      );
    }
    tables = migrate(tables);
  }
  const { tables: owned, orphanRowCount } = dropOrphans(tables);
  tables = owned;
  if (orphanRowCount > 0 && tables['sessions'].length === 0) {
    throw new BackupError('invalid', 'The backup has rows but no sessions.');
  }
  validateRows(tables);
  const exportedAt = data['exportedAt'];
  const app = data['app'];
  return {
    legacyTimeZone: formatVersion === LEGACY_FORMAT_VERSION,
    orphanRowCount,
    format: BACKUP_FORMAT,
    formatVersion,
    schemaVersion,
    exportedAt: typeof exportedAt === 'string' ? exportedAt : '',
    app: {
      version:
        isRecord(app) && typeof app['version'] === 'string'
          ? app['version']
          : '',
    },
    tables,
  };
}

/** Read, size-check, parse and validate a user-selected backup file. */
export async function readBackupFile(
  file: Blob,
  schemaVersion: number = db.verno,
): Promise<BackupFile> {
  if (file.size > BACKUP_MAX_BYTES) {
    throw new BackupError('tooLarge', 'The backup file is too large.');
  }
  return parseBackup(await file.text(), schemaVersion);
}

/** Marks a calculated session stale; the stale hooks may bump it again later. */
function markStale(row: unknown, now: Date): unknown {
  if (!isRecord(row) || row['status'] !== 'calculated') return row;
  return {
    ...row,
    ...staleSessionChanges({ calculatedAt: row['calculatedAt'], now }),
  };
}

/**
 * Replace all local data with the backup. Input and derived tables are cleared
 * and rewritten in one transaction. Calculated sessions keep `calculatedAt` and
 * get `dataUpdatedAt` bumped (as in the v15/v16 upgrades), so they show as
 * stale and the user recalculates.
 */
export async function importBackup(args: {
  backup: BackupFile;
  database?: KlopitDB | undefined;
}): Promise<ImportBackupResult> {
  const database = args.database ?? db;
  const file = args.backup;
  const names = [...INPUT_TABLES, ...DERIVED_TABLES];
  const now = new Date();
  await database.transaction(
    'rw',
    names.map((name) => database.table(name)),
    async () => {
      await Promise.all(names.map((name) => database.table(name).clear()));
      await Promise.all(
        INPUT_TABLES.map((name) => {
          const rows = file.tables[name] ?? [];
          return database
            .table(name)
            .bulkAdd(
              name === 'sessions'
                ? rows.map((row) => markStale(row, now))
                : rows,
            );
        }),
      );
    },
  );
  return {
    legacyTimeZone: file.legacyTimeZone ?? false,
    orphanRowCount: file.orphanRowCount ?? 0,
  };
}
