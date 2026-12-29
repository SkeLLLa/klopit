import { splitRatio } from '../../core/tax/corporate-actions.js';
import { dividendMatchKey } from '../../core/tax/dividends.js';
import type {
  CarryInPosition,
  CorporateAction,
  MergerTreatment,
  OtherCost,
  PriorYearLoss,
  RawCreditInterest,
  RawDividend,
  RawWithholdingTax,
  Trade,
} from '../../core/types.js';
import { db, type WithholdingTaxRecord } from '../db.js';
import { normalizeCarryInPosition } from './carry-in.js';
import {
  resolveDividendCountry,
  setSymbolCountryOverride,
} from './country-overrides.js';

// --- Validation errors ---

export type ManualEntryValidationCode =
  | 'withholding-negative'
  | 'withholding-exceeds-gross'
  | 'withholding-not-finite'
  | 'linked-key-change'
  | 'linked-amount-sign'
  | 'country-required'
  | 'amount-invalid'
  | 'symbol-required'
  | 'currency-required'
  | 'date-invalid'
  | 'settlement-before-trade'
  | 'foreign-tax-invalid'
  | 'new-shares-value-invalid'
  | 'split-ratio-invalid'
  | 'loss-year-invalid'
  | 'deducted-invalid'
  | 'deducted-exceeds-loss'
  | 'one-off-not-allowed'
  | 'cost-kind-invalid';

export class ManualEntryValidationError extends Error {
  readonly code: ManualEntryValidationCode;
  constructor(code: ManualEntryValidationCode) {
    super(`Invalid manual entry: ${code}`);
    this.name = 'ManualEntryValidationError';
    this.code = code;
  }
}

const isValidDate = (d: unknown): d is Date =>
  d instanceof Date && !Number.isNaN(d.getTime());

function checkFinite(value: number | undefined): void {
  if (value !== undefined && !Number.isFinite(value)) {
    throw new ManualEntryValidationError('amount-invalid');
  }
}

const startOfDay = (d: Date): number =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// --- Trades (full CRUD) ---

/**
 * Checks the fields a change touches, so an unrelated edit of an imported row
 * is never refused. Ownership cannot pass before the sale, so a settlement date
 * before the trade day is an input error (art. 17 ust. 1ab pkt 1 ustawy o
 * PIT).
 */
function checkTrade(args: { changes: Partial<Trade>; merged: Trade }): void {
  const { changes, merged } = args;
  checkFinite(changes.quantity);
  checkFinite(changes.price);
  checkFinite(changes.proceeds);
  checkFinite(changes.commission);
  if ('datetime' in changes && !isValidDate(changes.datetime)) {
    throw new ManualEntryValidationError('date-invalid');
  }
  if (
    ('settlementDate' in changes || 'datetime' in changes) &&
    merged.settlementDate !== undefined
  ) {
    if (!isValidDate(merged.settlementDate)) {
      throw new ManualEntryValidationError('date-invalid');
    }
    if (startOfDay(merged.settlementDate) < startOfDay(merged.datetime)) {
      throw new ManualEntryValidationError('settlement-before-trade');
    }
  }
  const { foreignTax, foreignTaxDate } = changes;
  if (
    foreignTax !== undefined &&
    (!Number.isFinite(foreignTax) || foreignTax < 0)
  ) {
    throw new ManualEntryValidationError('foreign-tax-invalid');
  }
  if (foreignTaxDate !== undefined && !isValidDate(foreignTaxDate)) {
    throw new ManualEntryValidationError('date-invalid');
  }
}

/** Foreign tax belongs to a sale, and its date to a tax amount. */
function foreignTaxFields(
  trade: Trade,
): Pick<Trade, 'foreignTax' | 'foreignTaxDate'> {
  const hasTax = trade.type === 'sell' && (trade.foreignTax ?? 0) > 0;
  return {
    foreignTax: hasTax ? trade.foreignTax : undefined,
    foreignTaxDate: hasTax ? trade.foreignTaxDate : undefined,
  };
}

export async function addTrade(args: {
  sessionId: string;
  trade: Trade;
}): Promise<number> {
  checkTrade({ changes: args.trade, merged: args.trade });
  const id = await db.trades.add({ ...args.trade, sessionId: args.sessionId });
  if (id === undefined) throw new Error('Failed to insert trade');
  return id;
}

/**
 * Applies `changes`; a key present with `undefined` clears the stored value
 * (Dexie deletes the property).
 */
export async function updateTrade(args: {
  id: number;
  changes: Partial<Trade>;
}): Promise<void> {
  const { id, changes } = args;
  await db.transaction('rw', db.trades, async () => {
    const stored = await db.trades.get(id);
    if (!stored) return;
    const merged = { ...stored, ...changes };
    checkTrade({ changes, merged });
    const touchesTax =
      'type' in changes ||
      'foreignTax' in changes ||
      'foreignTaxDate' in changes;
    await db.trades.update(id, {
      ...changes,
      ...(touchesTax ? foreignTaxFields(merged) : {}),
    });
  });
}

export async function deleteTrade(args: { id: number }): Promise<void> {
  await db.trades.delete(args.id);
}

// --- Dividends (full CRUD, with an optional linked withholding row) ---

function checkWithholding(withholding: number, gross: number): void {
  if (!Number.isFinite(withholding)) {
    throw new ManualEntryValidationError('withholding-not-finite');
  }
  if (withholding < 0) {
    throw new ManualEntryValidationError('withholding-negative');
  }
  if (withholding > gross) {
    throw new ManualEntryValidationError('withholding-exceeds-gross');
  }
}

const rowIds = (rows: { id?: number | undefined }[]): number[] =>
  rows.flatMap((r) => (r.id === undefined ? [] : [r.id]));

/** A complete, valid dividend for adding (throws ManualEntryValidationError). */
function validNewDividend(d: Partial<RawDividend>): RawDividend {
  if (!d.symbol?.trim()) {
    throw new ManualEntryValidationError('symbol-required');
  }
  if (!d.currency?.trim()) {
    throw new ManualEntryValidationError('currency-required');
  }
  if (!(d.date instanceof Date) || Number.isNaN(d.date.getTime())) {
    throw new ManualEntryValidationError('date-invalid');
  }
  if (d.amount === undefined || !Number.isFinite(d.amount) || d.amount <= 0) {
    throw new ManualEntryValidationError('amount-invalid');
  }
  return {
    ...d,
    symbol: d.symbol,
    currency: d.currency,
    date: d.date,
    amount: d.amount,
  };
}

async function linkedWithholdingRows(
  sessionId: string,
  dividendId: number,
): Promise<WithholdingTaxRecord[]> {
  return db.withholdingTaxes
    .where('sessionId')
    .equals(sessionId)
    .filter((r) => r.dividendId === dividendId)
    .toArray();
}

/**
 * Adds or updates a dividend and keeps its linked withholding row in sync, in
 * one transaction. `withholding` is the positive tax withheld: `undefined`
 * leaves linked rows alone (key fields are still synced), `0` deletes them.
 * `country` is written as a dividend-scope override only when the symbol's
 * country cannot be derived and the symbol has no override. Withholding > 0
 * needs a known country: the `XX` fallback would credit it at 19% instead of
 * the treaty rate (art. 30a ust. 9 ustawy o PIT).
 */
export async function saveDividend(args: {
  sessionId: string;
  id?: number | undefined;
  /** Full row when adding; partial changes when updating. */
  dividend: Partial<RawDividend>;
  withholding?: number | undefined;
  country?: string | undefined;
}): Promise<number> {
  const { sessionId, withholding } = args;
  return db.transaction(
    'rw',
    [
      db.dividends,
      db.withholdingTaxes,
      db.symbolCountryOverrides,
      db.trades,
      db.sessions,
    ],
    async () => {
      let id: number;
      const created =
        args.id === undefined ? validNewDividend(args.dividend) : undefined;
      const gross =
        args.dividend.amount ??
        (args.id === undefined
          ? undefined
          : (await db.dividends.get(args.id))?.amount);
      if (withholding !== undefined && gross !== undefined) {
        checkWithholding(withholding, gross);
      }

      if (args.id === undefined) {
        const added = await db.dividends.add({
          ...(created ?? validNewDividend(args.dividend)),
          sessionId,
          withholdingTax: 0,
        });
        if (added === undefined) throw new Error('Failed to insert dividend');
        id = added;
      } else {
        id = args.id;
        const updated = await db.dividends.update(id, args.dividend);
        if (updated === 0) throw new Error('Dividend not found');
      }
      const stored = await db.dividends.get(id);
      if (!stored) throw new Error('Failed to insert dividend');

      const linked = await linkedWithholdingRows(sessionId, id);
      const key = {
        symbol: stored.symbol,
        isin: stored.isin,
        currency: stored.currency,
        date: stored.date,
        kind: stored.kind,
      };
      if (withholding === undefined || withholding > 0) {
        // Keep the first linked row, drop duplicates.
        const first = linked.at(0);
        const rest = linked.slice(1);
        if (rest.length > 0) {
          await db.withholdingTaxes.bulkDelete(rowIds(rest));
        }
        if (first?.id !== undefined) {
          const amount =
            withholding === undefined ? first.amount : -withholding;
          if (amount >= 0) {
            throw new ManualEntryValidationError('linked-amount-sign');
          }
          if (-amount > stored.amount) {
            throw new ManualEntryValidationError('withholding-exceeds-gross');
          }
          await db.withholdingTaxes.update(first.id, {
            ...key,
            amount,
          });
        } else if (withholding !== undefined) {
          await db.withholdingTaxes.add({
            ...key,
            sessionId,
            amount: -withholding,
            dividendId: id,
          });
        }
      } else if (linked.length > 0) {
        await db.withholdingTaxes.bulkDelete(rowIds(linked));
      }

      const country = args.country?.trim().toUpperCase();
      const resolve = () =>
        resolveDividendCountry({
          sessionId,
          symbol: stored.symbol,
          isin: stored.isin,
        });
      let info = country || withholding ? await resolve() : undefined;
      if (
        country &&
        info?.source === 'unknown' &&
        info.overrideScope === undefined
      ) {
        await setSymbolCountryOverride({
          sessionId,
          symbol: stored.symbol,
          country,
          scope: 'dividends',
        });
        info = await resolve();
      }
      if (withholding && info?.country === 'XX') {
        throw new ManualEntryValidationError('country-required');
      }
      return id;
    },
  );
}

export async function addDividend(args: {
  sessionId: string;
  dividend: RawDividend;
}): Promise<number> {
  return saveDividend({ sessionId: args.sessionId, dividend: args.dividend });
}

export async function updateDividend(args: {
  id: number;
  changes: Partial<RawDividend>;
}): Promise<void> {
  const row = await db.dividends.get(args.id);
  if (!row) return;
  await saveDividend({
    sessionId: row.sessionId,
    id: args.id,
    dividend: args.changes,
  });
}

export async function deleteDividend(args: { id: number }): Promise<void> {
  await db.transaction('rw', [db.dividends, db.withholdingTaxes], async () => {
    const row = await db.dividends.get(args.id);
    if (row) {
      const linked = await linkedWithholdingRows(row.sessionId, args.id);
      await db.withholdingTaxes.bulkDelete(rowIds(linked));
    }
    await db.dividends.delete(args.id);
  });
}

// --- Withholding Taxes (add, edit, delete) ---

/** Free-standing withholding row (withheld: amount < 0, refund: amount > 0). */
export async function addWithholdingTax(args: {
  sessionId: string;
  withholding: RawWithholdingTax;
}): Promise<number> {
  const w = args.withholding;
  if (!Number.isFinite(w.amount) || w.amount === 0) {
    throw new ManualEntryValidationError('amount-invalid');
  }
  if (!w.symbol.trim()) {
    throw new ManualEntryValidationError('symbol-required');
  }
  if (!w.currency.trim()) {
    throw new ManualEntryValidationError('currency-required');
  }
  if (!(w.date instanceof Date) || Number.isNaN(w.date.getTime())) {
    throw new ManualEntryValidationError('date-invalid');
  }
  const id = await db.withholdingTaxes.add({
    ...w,
    symbol: w.symbol.trim().toUpperCase(),
    currency: w.currency.trim().toUpperCase(),
    sessionId: args.sessionId,
  });
  if (id === undefined) throw new Error('Failed to insert withholding tax');
  return id;
}

const LINKED_KEY_FIELDS = [
  'symbol',
  'isin',
  'date',
  'currency',
  'kind',
] as const;

export async function updateWithholdingTax(args: {
  id: number;
  changes: Partial<RawWithholdingTax>;
}): Promise<void> {
  await db.transaction('rw', [db.dividends, db.withholdingTaxes], async () => {
    const row = await db.withholdingTaxes.get(args.id);
    if (row?.dividendId !== undefined) {
      for (const field of LINKED_KEY_FIELDS) {
        if (!(field in args.changes)) continue;
        const next = args.changes[field];
        const current = row[field];
        const same =
          next instanceof Date && current instanceof Date
            ? next.getTime() === current.getTime()
            : next === current;
        if (!same) throw new ManualEntryValidationError('linked-key-change');
      }
      const amount = args.changes.amount;
      if (amount !== undefined) {
        if (!Number.isFinite(amount) || amount >= 0) {
          throw new ManualEntryValidationError('linked-amount-sign');
        }
        const dividend = await db.dividends.get(row.dividendId);
        if (dividend && -amount > dividend.amount) {
          throw new ManualEntryValidationError('withholding-exceeds-gross');
        }
      }
    } else {
      const { amount, date } = args.changes;
      if (amount !== undefined && (!Number.isFinite(amount) || amount === 0)) {
        throw new ManualEntryValidationError('amount-invalid');
      }
      if (date !== undefined && !isValidDate(date)) {
        throw new ManualEntryValidationError('date-invalid');
      }
    }
    await db.withholdingTaxes.update(args.id, args.changes);
  });
}

export async function deleteWithholdingTax(args: {
  id: number;
}): Promise<void> {
  await db.withholdingTaxes.delete(args.id);
}

/**
 * For the dividend table and form: the linked withholding row per dividend, and
 * the match keys of imported/free-standing (unlinked) withholding rows.
 */
export async function listDividendWithholding(args: {
  sessionId: string;
}): Promise<{
  linkedByDividendId: Map<number, WithholdingTaxRecord>;
  unlinkedKeys: Set<string>;
}> {
  const rows = await db.withholdingTaxes
    .where('sessionId')
    .equals(args.sessionId)
    .toArray();
  const linkedByDividendId = new Map<number, WithholdingTaxRecord>();
  const unlinkedKeys = new Set<string>();
  for (const row of rows) {
    if (row.dividendId !== undefined) {
      if (!linkedByDividendId.has(row.dividendId)) {
        linkedByDividendId.set(row.dividendId, row);
      }
    } else {
      unlinkedKeys.add(dividendMatchKey(row));
    }
  }
  return { linkedByDividendId, unlinkedKeys };
}

// --- Corporate Actions (add transfer, edit/delete) ---

/**
 * Manual transfer of shares between two accounts (not a sale; lots keep their
 * cost and purchase date). Stored as a corporate action, so it is kept like the
 * other rows of that table.
 */
export async function addTransfer(args: {
  sessionId: string;
  transfer: CorporateAction;
}): Promise<number> {
  const id = await db.corporateActions.add({
    ...args.transfer,
    type: 'transfer',
    sessionId: args.sessionId,
  });
  if (id === undefined) throw new Error('Failed to insert transfer');
  return id;
}

export async function updateCorporateAction(args: {
  id: number;
  changes: Partial<CorporateAction>;
}): Promise<void> {
  const { newSharesValue, type } = args.changes;
  if (
    newSharesValue !== undefined &&
    (!Number.isFinite(newSharesValue) || newSharesValue < 0)
  ) {
    throw new ManualEntryValidationError('new-shares-value-invalid');
  }
  if (
    type !== undefined ||
    'numerator' in args.changes ||
    'denominator' in args.changes
  ) {
    const stored = await db.corporateActions.get(args.id);
    const merged = stored && { ...stored, ...args.changes };
    if (merged?.type === 'stock-split' && splitRatio(merged) === undefined) {
      throw new ManualEntryValidationError('split-ratio-invalid');
    }
  }
  await db.corporateActions.update(args.id, {
    ...args.changes,
    // Only a merger has a treatment.
    ...(type !== undefined && type !== 'merger'
      ? { mergerTreatment: undefined }
      : {}),
  });
}

/**
 * The treatment to offer for confirmation. Every neutral case of art. 24 ust.
 * 8da ustawy o PIT needs a Polish company, so a merger of two foreign issuers
 * falls under art. 24 ust. 5 pkt 6 and 7a. No suggestion while an ISIN is
 * missing: the issuer's country is then not known.
 */
export function suggestMergerTreatment(
  action: Pick<
    CorporateAction,
    'type' | 'isin' | 'targetIsin' | 'mergerTreatment'
  >,
): MergerTreatment | undefined {
  if (action.type !== 'merger' || action.mergerTreatment) return undefined;
  const isins = [action.isin?.trim(), action.targetIsin?.trim()];
  return isins.every((isin) => isin && !isin.toUpperCase().startsWith('PL'))
    ? 'taxable'
    : undefined;
}

export async function deleteCorporateAction(args: {
  id: number;
}): Promise<void> {
  await db.corporateActions.delete(args.id);
}

// --- Carry-in Positions (full CRUD) ---

async function sessionYear(sessionId: string): Promise<number | undefined> {
  return (await db.sessions.get(sessionId))?.year;
}

/**
 * Validates via {@link normalizeCarryInPosition} (throws
 * CarryInValidationError).
 */
export async function addCarryInPosition(args: {
  sessionId: string;
  position: CarryInPosition;
}): Promise<number> {
  const position = normalizeCarryInPosition(args.position, {
    sessionYear: await sessionYear(args.sessionId),
  });
  const id = await db.carryInPositions.add({
    ...position,
    sessionId: args.sessionId,
  });
  if (id === undefined) throw new Error('Failed to insert carry-in position');
  return id;
}

/**
 * Merge `changes` into the stored row and validate the result as a whole, so
 * cross-field rules (currency / acquisition date / year) always hold.
 */
export async function updateCarryInPosition(args: {
  id: number;
  changes: Partial<CarryInPosition>;
}): Promise<void> {
  const existing = await db.carryInPositions.get(args.id);
  if (!existing)
    throw new Error(`Carry-in position ${String(args.id)} not found`);
  const merged = { ...existing, ...args.changes };
  // A PLN override would silently hide an edited cost or currency: drop it
  // unless the change sets it too.
  const { changes } = args;
  const costEdited =
    ('costBasis' in changes && changes.costBasis !== existing.costBasis) ||
    ('currency' in changes &&
      (changes.currency ?? 'PLN') !== (existing.currency ?? 'PLN'));
  if (costEdited && !('costBasisPln' in changes)) delete merged.costBasisPln;
  await db.carryInPositions.put(
    normalizeCarryInPosition(merged, {
      sessionYear: await sessionYear(existing.sessionId),
    }),
  );
}

export async function deleteCarryInPosition(args: {
  id: number;
}): Promise<void> {
  await db.carryInPositions.delete(args.id);
}

// --- Credit Interest (edit/delete) ---

export async function updateCreditInterest(args: {
  id: number;
  changes: Partial<RawCreditInterest>;
}): Promise<void> {
  const { amount, date, currency } = args.changes;
  checkFinite(amount);
  if (date !== undefined && !isValidDate(date)) {
    throw new ManualEntryValidationError('date-invalid');
  }
  if (currency !== undefined && !currency.trim()) {
    throw new ManualEntryValidationError('currency-required');
  }
  await db.creditInterests.update(args.id, args.changes);
}

export async function deleteCreditInterest(args: {
  id: number;
}): Promise<void> {
  await db.creditInterests.delete(args.id);
}

// --- Other costs (full CRUD) ---

const OTHER_COST_KINDS: Record<OtherCost['kind'], true> = {
  'margin-interest': true,
  'account-fee': true,
  'market-data': true,
};

/**
 * Costs for PIT-38 poz. 23 that belong to no single trade: art. 23 ust. 1 pkt
 * 38b ustawy o PIT (margin interest) and KIS 716620 (account and market-data
 * fees).
 */
function validOtherCost(cost: OtherCost): OtherCost {
  if (!Object.hasOwn(OTHER_COST_KINDS, cost.kind)) {
    throw new ManualEntryValidationError('cost-kind-invalid');
  }
  if (!isValidDate(cost.date)) {
    throw new ManualEntryValidationError('date-invalid');
  }
  if (!Number.isFinite(cost.amount) || cost.amount <= 0) {
    throw new ManualEntryValidationError('amount-invalid');
  }
  const currency = cost.currency.trim().toUpperCase();
  if (!currency) throw new ManualEntryValidationError('currency-required');
  return { ...cost, currency, note: cost.note?.trim() || undefined };
}

export async function addOtherCost(args: {
  sessionId: string;
  cost: OtherCost;
}): Promise<number> {
  const id = await db.otherCosts.add({
    ...validOtherCost(args.cost),
    sessionId: args.sessionId,
  });
  if (id === undefined) throw new Error('Failed to insert cost');
  return id;
}

export async function updateOtherCost(args: {
  id: number;
  cost: OtherCost;
}): Promise<void> {
  await db.otherCosts.update(args.id, validOtherCost(args.cost));
}

export async function deleteOtherCost(args: { id: number }): Promise<void> {
  await db.otherCosts.delete(args.id);
}

// --- Prior-Year Losses (full CRUD) ---

/**
 * First loss year the one-off deduction covers: art. 38 ust. 1 of the act of 23
 * October 2018 (Dz.U. 2018 poz. 2244).
 */
export const ONE_OFF_LOSS_FIRST_YEAR = 2019;

/** Whether art. 9 ust. 3 pkt 2 ustawy o PIT can still be used for this loss. */
export function isOneOffLossAllowed(
  loss: Pick<PriorYearLoss, 'year' | 'oneOffUsed'>,
): boolean {
  return loss.year >= ONE_OFF_LOSS_FIRST_YEAR && !loss.oneOffUsed;
}

function checkPriorYearLoss(loss: PriorYearLoss): void {
  if (!Number.isInteger(loss.year) || loss.year < 1900) {
    throw new ManualEntryValidationError('loss-year-invalid');
  }
  if (!Number.isFinite(loss.totalLossPln) || loss.totalLossPln <= 0) {
    throw new ManualEntryValidationError('amount-invalid');
  }
  if (
    !Number.isFinite(loss.alreadyDeductedPln) ||
    loss.alreadyDeductedPln < 0
  ) {
    throw new ManualEntryValidationError('deducted-invalid');
  }
  if (loss.alreadyDeductedPln > loss.totalLossPln) {
    throw new ManualEntryValidationError('deducted-exceeds-loss');
  }
  if (loss.method === 'one-off' && !isOneOffLossAllowed(loss)) {
    throw new ManualEntryValidationError('one-off-not-allowed');
  }
}

export async function addPriorYearLoss(args: {
  sessionId: string;
  loss: PriorYearLoss;
}): Promise<number> {
  checkPriorYearLoss(args.loss);
  const id = await db.priorLosses.add({
    ...args.loss,
    sessionId: args.sessionId,
  });
  if (id === undefined) throw new Error('Failed to insert prior-year loss');
  return id;
}

export async function updatePriorYearLoss(args: {
  id: number;
  changes: Partial<PriorYearLoss>;
}): Promise<void> {
  await db.transaction('rw', db.priorLosses, async () => {
    const stored = await db.priorLosses.get(args.id);
    if (!stored) return;
    checkPriorYearLoss({ ...stored, ...args.changes });
    await db.priorLosses.update(args.id, args.changes);
  });
}

export async function deletePriorYearLoss(args: { id: number }): Promise<void> {
  await db.priorLosses.delete(args.id);
}
