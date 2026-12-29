import type {
  CalculationNotice,
  DraftNoticeCode,
  InfoNoticeCode,
  NoticeCode,
  Pit38Fields,
} from '../../core/types.js';

import { m } from '#lib/paraglide/messages.js';
import { InputsChangedError } from '#lib/services/session.js';

/** Counts from the stored tax summary that make the PIT-38 a draft. */
export interface IncompleteCounts {
  missingRateCount?: number | undefined;
  missingCostCount?: number | undefined;
  inconsistentCarryInCount?: number | undefined;
  unassignedOverlapCount?: number | undefined;
  unmatchedShortCoverCount?: number | undefined;
  mergedShortCount?: number | undefined;
}

export interface TaxFormProblems extends IncompleteCounts {
  notices?: readonly CalculationNotice[] | undefined;
}

/** True when a count makes the form a draft. Absent counts are 0. */
export function hasIncompleteCounts(
  counts: IncompleteCounts | undefined,
): boolean {
  if (!counts) return false;
  return (
    (counts.missingRateCount ?? 0) +
      (counts.missingCostCount ?? 0) +
      (counts.inconsistentCarryInCount ?? 0) +
      (counts.unassignedOverlapCount ?? 0) +
      (counts.unmatchedShortCoverCount ?? 0) +
      (counts.mergedShortCount ?? 0) >
    0
  );
}

/** True when the results must not be filed. */
export function isTaxFormIncomplete(
  problems: TaxFormProblems | undefined,
): boolean {
  return (
    hasIncompleteCounts(problems) ||
    (problems?.notices ?? []).some((notice) => notice.severity === 'draft')
  );
}

export type CopyBlock = 'stale' | 'incomplete' | null;

/**
 * Why PIT-38 values must not be copied. Stale wins: recalculating comes first
 * and may clear "incomplete".
 */
export function copyBlockReason(args: {
  stale: boolean;
  incomplete: boolean;
}): CopyBlock {
  if (args.stale) return 'stale';
  if (args.incomplete) return 'incomplete';
  return null;
}

/** Text of a failed calculation in the user's language. */
export function describeCalculationError(error: unknown): string {
  if (error instanceof InputsChangedError) {
    return m.tradeinput_inputs_changed();
  }
  return m.tax_error_calculation({
    error: error instanceof Error ? error.message : String(error),
  });
}

/** Income above which the solidarity levy is due (art. 30h ust. 1-2 updof). */
export const SOLIDARITY_LEVY_THRESHOLD_PLN = 1_000_000;

/** The levy covers income earned from this year on. */
const SOLIDARITY_LEVY_FIRST_YEAR = 2019;

/**
 * True when the income on this form alone is above the levy threshold. Losses
 * of earlier years are subtracted first (poz. 28 - poz. 30), as KIS confirmed
 * in ruling 702679.
 */
export function exceedsSolidarityLevyThreshold(args: {
  pit38: Pick<Pit38Fields, 28 | 30>;
  year: number;
}): boolean {
  return (
    args.year >= SOLIDARITY_LEVY_FIRST_YEAR &&
    args.pit38[28] - args.pit38[30] > SOLIDARITY_LEVY_THRESHOLD_PLN
  );
}

/** Years named in notice texts. */
export interface NoticeYears {
  previousYear: string;
  year: string;
  nextYear: string;
}

type TextFn = (years: NoticeYears) => string;

export interface NoticeContent {
  title: TextFn;
  text: TextFn;
  /** What clears the notice; every draft notice has one. */
  action?: TextFn | undefined;
  /** Page where the user can act on it, as an unlocalized path. */
  fix?: string | undefined;
  docs: DocsPage;
}

/** Docs page about a notice or option, with its unlocalized path. */
export interface DocsPage {
  path: string;
  label: () => string;
}

export const DOCS = {
  pit38: { path: '/docs/pit-38', label: m.nav_docs_pit38 },
  pitZg: { path: '/docs/pit-zg', label: m.nav_docs_pitzg },
  tradeDates: {
    path: '/docs/trade-vs-settlement-date',
    label: m.nav_docs_trade_settlement,
  },
  dividends: {
    path: '/docs/dividends/us-15-or-19',
    label: m.nav_docs_div_usa,
  },
  ibkr: { path: '/docs/ibkr', label: m.nav_docs_ib },
  mergers: { path: '/docs/ibkr#mergers', label: m.docs_legal_merger_title },
  shortSales: {
    path: '/docs/ibkr#short-sales',
    label: m.docs_legal_shorts_title,
  },
  formSections: {
    path: '/docs/pit-38#sekcje',
    label: m.page_pit38_sec4_title,
  },
  correction: {
    path: '/docs/pit-38#korekta',
    label: m.docs_legal_correction_title,
  },
} satisfies Record<string, DocsPage>;

export const DRAFT_NOTICES: Record<
  DraftNoticeCode,
  NoticeContent & { action: TextFn }
> = {
  'merger-unclassified': {
    title: m.calc_notice_merger_unclassified_title,
    text: m.calc_notice_merger_unclassified_text,
    action: m.calc_notice_merger_unclassified_action,
    fix: '/data',
    docs: DOCS.mergers,
  },
  'merger-value-missing': {
    title: m.calc_notice_merger_value_title,
    text: m.calc_notice_merger_value_text,
    action: m.calc_notice_merger_value_action,
    fix: '/data',
    docs: DOCS.mergers,
  },
  'split-ratio-invalid': {
    title: m.calc_notice_split_ratio_title,
    text: m.calc_notice_split_ratio_text,
    action: m.calc_notice_split_ratio_action,
    fix: '/data',
    docs: DOCS.ibkr,
  },
  'boundary-sales-undecided': {
    title: m.calc_notice_boundary_undecided_title,
    text: m.calc_notice_boundary_undecided_text,
    action: m.calc_notice_boundary_undecided_action,
    docs: DOCS.tradeDates,
  },
  'basis-switch-gap': {
    title: m.calc_notice_basis_switch_gap_title,
    text: m.calc_notice_basis_switch_gap_text,
    action: m.calc_notice_basis_switch_gap_action,
    docs: DOCS.tradeDates,
  },
  'boundary-sales-doubled': {
    title: m.calc_notice_boundary_doubled_title,
    text: m.calc_notice_boundary_doubled_text,
    action: m.calc_notice_boundary_doubled_action,
    fix: '/data',
    docs: DOCS.tradeDates,
  },
  'boundary-sales-missing': {
    title: m.calc_notice_boundary_missing_title,
    text: m.calc_notice_boundary_missing_text,
    action: m.calc_notice_boundary_missing_action,
    fix: '/data',
    docs: DOCS.tradeDates,
  },
  'reversal-ambiguous': {
    title: m.calc_notice_reversal_title,
    text: m.calc_notice_reversal_text,
    action: m.calc_notice_reversal_action,
    fix: '/data',
    docs: DOCS.correction,
  },
  'carry-in-date-conflict': {
    title: m.calc_notice_carry_in_date_title,
    text: m.calc_notice_carry_in_date_text,
    action: m.calc_notice_carry_in_date_action,
    fix: '/data#carry-in',
    docs: DOCS.tradeDates,
  },
  'country-conflict': {
    title: m.calc_notice_country_conflict_title,
    text: m.calc_notice_country_conflict_text,
    action: m.calc_notice_country_conflict_action,
    fix: '/data',
    docs: DOCS.dividends,
  },
  'credit-country-unknown': {
    title: m.calc_notice_country_unknown_title,
    text: m.calc_notice_country_unknown_text,
    action: m.calc_notice_country_unknown_action,
    fix: '/data',
    docs: DOCS.dividends,
  },
  'currency-unsupported': {
    title: m.calc_notice_currency_unsupported_title,
    text: m.calc_notice_currency_unsupported_text,
    action: m.calc_notice_currency_unsupported_action,
    fix: '/data',
    docs: DOCS.tradeDates,
  },
  'polish-dividend': {
    title: m.calc_notice_polish_dividend_title,
    text: m.calc_notice_polish_dividend_text,
    action: m.calc_notice_polish_dividend_action,
    fix: '/data',
    docs: DOCS.formSections,
  },
  'sale-tax-suspected': {
    title: m.calc_notice_sale_tax_title,
    text: m.calc_notice_sale_tax_text,
    action: m.calc_notice_sale_tax_action,
    fix: '/data',
    docs: DOCS.pitZg,
  },
};

const INFO_NOTICES: Record<InfoNoticeCode, NoticeContent> = {
  'boundary-sales-excluded': {
    title: m.calc_notice_boundary_excluded_title,
    text: m.calc_notice_boundary_excluded_text,
    docs: DOCS.tradeDates,
  },
  'boundary-sales-counted': {
    title: m.calc_notice_boundary_counted_title,
    text: m.calc_notice_boundary_counted_text,
    docs: DOCS.tradeDates,
  },
  'settles-next-year': {
    title: m.calc_notice_settles_next_year_title,
    text: m.calc_notice_settles_next_year_text,
    docs: DOCS.tradeDates,
  },
  'settlement-estimated-year-end': {
    title: m.calc_notice_settlement_estimated_title,
    text: m.calc_notice_settlement_estimated_text,
    fix: '/data',
    docs: DOCS.tradeDates,
  },
  'check-previous-december': {
    title: m.calc_notice_previous_december_title,
    text: m.calc_notice_previous_december_text,
    fix: '/data',
    docs: DOCS.tradeDates,
  },
  'borrow-fee-unallocated': {
    title: m.calc_notice_borrow_fee_unallocated_title,
    text: m.calc_notice_borrow_fee_unallocated_text,
    docs: DOCS.shortSales,
  },
  'merger-cash-mismatch': {
    title: m.calc_notice_merger_cash_title,
    text: m.calc_notice_merger_cash_text,
    docs: DOCS.mergers,
  },
  'merger-neutral-repeated': {
    title: m.calc_notice_merger_repeated_title,
    text: m.calc_notice_merger_repeated_text,
    fix: '/data',
    docs: DOCS.ibkr,
  },
  'nbp-table-b': {
    title: m.calc_notice_table_b_title,
    text: m.calc_notice_table_b_text,
    docs: DOCS.tradeDates,
  },
  'other-costs-after-year': {
    title: m.calc_notice_other_costs_title,
    text: m.calc_notice_other_costs_late_text,
    fix: '/data',
    docs: DOCS.pit38,
  },
  'other-costs-without-sales': {
    title: m.calc_notice_other_costs_title,
    text: m.calc_notice_other_costs_text,
    docs: DOCS.pit38,
  },
  'polish-dividend-withheld': {
    title: m.calc_notice_polish_withheld_title,
    text: m.calc_notice_polish_withheld_text,
    docs: DOCS.pit38,
  },
  'refund-add-back-assumed': {
    title: m.calc_notice_refund_title,
    text: m.calc_notice_refund_text,
    docs: DOCS.dividends,
  },
  'skipped-rows': {
    title: m.calc_notice_skipped_rows_title,
    text: m.calc_notice_skipped_rows_text,
    fix: '/data',
    docs: DOCS.ibkr,
  },
};

export const NOTICE_CONTENT: Record<NoticeCode, NoticeContent> = {
  ...DRAFT_NOTICES,
  ...INFO_NOTICES,
};
