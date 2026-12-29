import {
  ManualEntryValidationError,
  type ManualEntryValidationCode,
} from '../services/data.js';

import { m } from '#lib/paraglide/messages.js';

export type DividendInputError =
  | 'required'
  | 'date-format'
  | 'must-be-positive'
  | 'must-be-non-negative'
  | 'withholding-exceeds-gross'
  | 'country-code'
  | 'country-required-for-withholding';

export type DividendInputField =
  | 'symbol'
  | 'date'
  | 'amount'
  | 'currency'
  | 'withholding'
  | 'country';

export const COUNTRY_CODE_RE = /^[A-Za-z]{2}$/;

/**
 * The ISIN shared by all `dividends` of `symbol`, or `undefined` when they have
 * none or several (a withholding row must carry it to match them).
 */
export function sharedIsin(
  dividends: readonly { symbol: string; isin?: string | undefined }[],
  symbol: string,
): string | undefined {
  const isins = new Set(
    dividends.filter((d) => d.symbol === symbol).map((d) => d.isin),
  );
  const [only] = isins;
  return isins.size === 1 ? only : undefined;
}

/** Svelte's number inputs bind a number, or null when empty or invalid. */
export type NumberInput = string | number | null | undefined;

/** Parsed amount; `undefined` when empty, `NaN` when not a number. */
export function parseNumberInput(value: NumberInput): number | undefined {
  if (typeof value === 'number') return value;
  const t = value?.trim() ?? '';
  return t === '' ? undefined : Number(t);
}

const ENTRY_ERROR_TEXT: Record<ManualEntryValidationCode, () => string> = {
  'withholding-negative': m.data_validation_must_be_non_negative,
  'withholding-not-finite': m.data_validation_must_be_non_negative,
  'foreign-tax-invalid': m.data_validation_must_be_non_negative,
  'new-shares-value-invalid': m.data_validation_must_be_non_negative,
  'split-ratio-invalid': m.data_split_ratio_invalid,
  'deducted-invalid': m.data_validation_must_be_non_negative,
  'withholding-exceeds-gross': m.data_validation_withholding_exceeds_gross,
  'linked-key-change': m.data_withholding_amount_hint,
  'linked-amount-sign': m.data_withholding_amount_hint,
  'country-required': m.data_validation_country_required_for_withholding,
  'amount-invalid': m.tradeinput_amount_invalid,
  'symbol-required': m.tradeinput_symbol_required,
  'currency-required': m.tradeinput_currency_required,
  'date-invalid': m.tradeinput_date_invalid,
  'settlement-before-trade': m.tradeinput_settlement_before_trade,
  'loss-year-invalid': m.lossmethod_error_year,
  'deducted-exceeds-loss': m.lossmethod_error_deducted,
  'one-off-not-allowed': m.lossmethod_error_one_off,
  'cost-kind-invalid': m.data_validation_required,
};

/** Translated text for an entry the data service refused, or a failed write. */
export function describeEntryError(e: unknown): string {
  if (e instanceof ManualEntryValidationError)
    return ENTRY_ERROR_TEXT[e.code]();
  return m.tradeinput_save_failed({
    error: e instanceof Error ? e.message : String(e),
  });
}

/**
 * Validates the manual dividend form. `countryKnown` is true when the
 * calculator can derive the dividend's country without the `country` input.
 */
export function validateDividendInput(args: {
  symbol: string;
  dateText: string;
  dateParsed: boolean;
  amount: NumberInput;
  currency: string;
  withholding: NumberInput;
  withholdingLocked: boolean;
  country: string;
  countryInputShown: boolean;
  countryKnown: boolean;
}): Partial<Record<DividendInputField, DividendInputError>> {
  const e: Partial<Record<DividendInputField, DividendInputError>> = {};
  if (!args.symbol.trim()) e.symbol = 'required';
  if (!args.dateText.trim()) e.date = 'required';
  else if (!args.dateParsed) e.date = 'date-format';
  const amount = parseNumberInput(args.amount) ?? NaN;
  if (!Number.isFinite(amount) || amount <= 0) e.amount = 'must-be-positive';
  if (!args.currency.trim()) e.currency = 'required';

  const withholding = args.withholdingLocked
    ? undefined
    : parseNumberInput(args.withholding);
  if (withholding !== undefined) {
    if (!Number.isFinite(withholding) || withholding < 0) {
      e.withholding = 'must-be-non-negative';
    } else if (e.amount === undefined && withholding > amount) {
      e.withholding = 'withholding-exceeds-gross';
    }
  }

  const country = args.country.trim();
  if (
    args.countryInputShown &&
    country !== '' &&
    // XX is the calculator's "unknown", which would credit at 19%.
    (!COUNTRY_CODE_RE.test(country) || country.toUpperCase() === 'XX')
  ) {
    e.country = 'country-code';
  } else if (
    withholding !== undefined &&
    withholding > 0 &&
    e.withholding === undefined &&
    !args.countryKnown &&
    country === ''
  ) {
    e.country = 'country-required-for-withholding';
  }
  return e;
}
