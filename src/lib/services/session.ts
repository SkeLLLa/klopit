import { typeid } from 'typeid-js';

import {
  yearEndDisposals,
  type PreviousYearSession,
} from '../../core/tax/year-end.js';
import type {
  BoundarySales,
  CalculationOptions,
  ImportWarning,
} from '../../core/types.js';
import { db, type ImportedFileRecord, type SessionRecord } from '../db.js';
import { isSessionStale } from '../utils/stale.js';
import { mergeImportWarnings } from './import-warnings.js';

/**
 * The inputs kept changing while a calculation ran, or the session was deleted,
 * so its result was not stored. Callers show their own translated text.
 */
export class InputsChangedError extends Error {
  constructor() {
    super('The session data changed during the calculation.');
    this.name = 'InputsChangedError';
  }
}

/** {@link isSessionStale} for a stored session and its stored result. */
export async function isStoredResultStale(args: {
  sessionId: string;
}): Promise<boolean> {
  const [session, summary] = await Promise.all([
    db.sessions.get(args.sessionId),
    db.taxSummaries.get(args.sessionId),
  ]);
  return isSessionStale({
    calculatedAt: session?.calculatedAt,
    dataUpdatedAt: session?.dataUpdatedAt,
    summary,
    ...(session
      ? {
          previousYear: previousYearFingerprint(
            await readPreviousYearSessions({ year: session.year }),
          ),
        }
      : {}),
  });
}

/**
 * What the calculation of `year` reads from the sessions for the year before.
 * Only Dexie calls are awaited, so it can run inside a transaction.
 */
export async function readPreviousYearSessions(args: {
  year: number;
}): Promise<PreviousYearSession[]> {
  const year = args.year - 1;
  const sessions = await db.sessions.where('year').equals(year).toArray();
  return Promise.all(
    sessions.map(async (session): Promise<PreviousYearSession> => {
      const trades = await db.trades
        .where('sessionId')
        .equals(session.id)
        .toArray();
      return {
        tradeDateBasis: resolveCalculationOptions({ session }).tradeDateBasis,
        calculated: session.status === 'calculated',
        hasTrades: trades.length > 0,
        disposals: yearEndDisposals({ trades, year }),
      };
    }),
  );
}

/**
 * Text that differs whenever those facts do. It is stored with the result and
 * compared with the current one, so that a result is stale after any change it
 * depends on, whoever made it: an edit, a deletion or a calculation of the
 * earlier session.
 */
export function previousYearFingerprint(
  sessions: readonly PreviousYearSession[],
): string {
  return JSON.stringify(sessions);
}

/**
 * Decide in which year the sales around the turn of the year count, in this
 * session and in those for the year before. An answer in one of them alone
 * would count the sales twice or never.
 */
export async function assignBoundarySales(args: {
  sessionId: string;
  answer: BoundarySales;
}): Promise<void> {
  const { sessionId, answer } = args;
  const now = new Date();
  await db.transaction('rw', db.sessions, async () => {
    const session = await db.sessions.get(sessionId);
    if (!session) return;
    await db.sessions.update(sessionId, {
      boundarySales: answer,
      ...(answer === 'this-year' ? { tradeDateBasis: 'settlement' } : {}),
      dataUpdatedAt: now,
      updatedAt: now,
    });
    await db.sessions
      .where('year')
      .equals(session.year - 1)
      .filter((before) => {
        const usesSettlement =
          resolveCalculationOptions({ session: before }).tradeDateBasis ===
          'settlement';
        return usesSettlement === (answer === 'previous-year');
      })
      .modify({
        tradeDateBasis: answer === 'this-year' ? 'settlement' : 'trade',
        dataUpdatedAt: now,
        updatedAt: now,
      });
  });
}

/**
 * The options to calculate a session with. Nothing else reads the raw session
 * fields to calculate; the fallbacks are the behaviour before v18.
 */
export function resolveCalculationOptions(args: {
  session: Pick<
    SessionRecord,
    | 'tradeDateBasis'
    | 'dividendCreditCap'
    | 'shortBorrowFees'
    | 'reduceAdrFeesFromDividends'
    | 'boundarySales'
  >;
}): CalculationOptions {
  const { session } = args;
  return {
    tradeDateBasis: session.tradeDateBasis ?? 'trade',
    dividendCreditCap: session.dividendCreditCap ?? 'treaty',
    shortBorrowFees: session.shortBorrowFees ?? 'exclude',
    reduceAdrFeesFromDividends: session.reduceAdrFeesFromDividends ?? false,
    boundarySales: session.boundarySales,
  };
}

/** Create a new tax calculation session */
export async function createSession(args: {
  year: number;
}): Promise<SessionRecord> {
  const session: SessionRecord = {
    id: typeid('session').toString(),
    year: args.year,
    createdAt: new Date(),
    updatedAt: new Date(),
    files: [],
    status: 'draft',
    showDividendsInPitZg: false,
    reduceAdrFeesFromDividends: false,
    useSettlementDateForTradeRates: false,
    tradeDateBasis: 'settlement',
    dividendCreditCap: 'treaty',
    shortBorrowFees: 'deduct',
  };
  await db.sessions.add(session);
  return session;
}

/** Get all sessions ordered by year descending */
export async function listSessions(): Promise<SessionRecord[]> {
  // oxlint-disable-next-line unicorn/no-array-reverse -- Dexie Collection#reverse(), not Array#reverse()
  return db.sessions.orderBy('year').reverse().toArray();
}

/** Get a session by ID */
export async function getSession(args: {
  id: string;
}): Promise<SessionRecord | undefined> {
  return db.sessions.get(args.id);
}

/** Update session metadata */
export async function updateSession(args: {
  id: string;
  changes: Partial<
    Pick<
      SessionRecord,
      | 'residencyStartDate'
      | 'status'
      | 'oppKrs'
      | 'oppDetails'
      | 'oppConsent'
      | 'dataUpdatedAt'
      | 'calculatedAt'
      | 'showDividendsInPitZg'
      | 'reduceAdrFeesFromDividends'
      | 'useSettlementDateForTradeRates'
      | 'tradeDateBasis'
      | 'dividendCreditCap'
      | 'shortBorrowFees'
      | 'boundarySales'
      | 'refundCreditClaimedPln'
      | 'rulesNoticePending'
      | 'schwabFmvNoticeDismissed'
      | 'perAccountFifoNoticePending'
    >
  >;
}): Promise<void> {
  await db.sessions.update(args.id, {
    ...args.changes,
    updatedAt: new Date(),
  });
}

/** Record an imported file in the session */
export async function addImportedFile(args: {
  sessionId: string;
  file: ImportedFileRecord;
}): Promise<void> {
  const session = await db.sessions.get(args.sessionId);
  if (!session) throw new Error(`Session not found: ${args.sessionId}`);
  await db.sessions.update(args.sessionId, {
    files: [...session.files, args.file],
    updatedAt: new Date(),
  });
}

/** Append import warnings to a session. */
export async function appendImportWarnings(args: {
  sessionId: string;
  warnings: ImportWarning[];
}): Promise<void> {
  if (args.warnings.length === 0) return;
  const session = await db.sessions.get(args.sessionId);
  if (!session) throw new Error(`Session not found: ${args.sessionId}`);
  await db.sessions.update(args.sessionId, {
    importWarnings: mergeImportWarnings({
      warnings: [...(session.importWarnings ?? []), ...args.warnings],
    }),
    updatedAt: new Date(),
  });
}

/** Delete a session and all associated data */
export async function deleteSession(args: { id: string }): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.sessions,
      db.trades,
      db.dividends,
      db.withholdingTaxes,
      db.carryInPositions,
      db.transactionFees,
      db.creditInterests,
      db.corporateActions,
      db.priorLosses,
      db.symbolCountryOverrides,
      db.otherCosts,
      db.tradeResults,
      db.dividendResults,
      db.creditInterestResults,
      db.taxSummaries,
    ],
    async () => {
      await Promise.all([
        db.sessions.delete(args.id),
        db.trades.where('sessionId').equals(args.id).delete(),
        db.dividends.where('sessionId').equals(args.id).delete(),
        db.withholdingTaxes.where('sessionId').equals(args.id).delete(),
        db.carryInPositions.where('sessionId').equals(args.id).delete(),
        db.transactionFees.where('sessionId').equals(args.id).delete(),
        db.creditInterests.where('sessionId').equals(args.id).delete(),
        db.corporateActions.where('sessionId').equals(args.id).delete(),
        db.priorLosses.where('sessionId').equals(args.id).delete(),
        db.symbolCountryOverrides.where('sessionId').equals(args.id).delete(),
        db.otherCosts.where('sessionId').equals(args.id).delete(),
        db.tradeResults.where('sessionId').equals(args.id).delete(),
        db.dividendResults.where('sessionId').equals(args.id).delete(),
        db.creditInterestResults.where('sessionId').equals(args.id).delete(),
        db.taxSummaries.delete(args.id),
      ]);
    },
  );
}
