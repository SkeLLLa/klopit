/** Tax rate for capital gains and dividends (art. 30b ust. 1) */
export const TAX_RATE = 0.19;

// ---------------------------------------------------------------------------
// Broker identifiers
// ---------------------------------------------------------------------------

export const BrokerId = {
  InteractiveBrokers: 'ibkr',
  IbiCapital: 'ibi',
  Schwab: 'schwab',
} as const;

export type BrokerId = (typeof BrokerId)[keyof typeof BrokerId];

// ---------------------------------------------------------------------------
// Calculation options (one set per session)
// ---------------------------------------------------------------------------

/**
 * Date that decides the NBP rate and the tax year of securities trades.
 *
 * - `settlement` — ownership passes at settlement (art. 17 ust. 1ab pkt 1, art.
 *   11a ust. 1-2, art. 24 ust. 13 updof; KIS 716620, KIS 351.2024).
 * - `trade` — the trade day, for brokers whose terms transfer ownership then, or
 *   to stay consistent with returns already filed.
 * - `settlement-rate-only` — settlement date for the rate, trade date for the
 *   year. Only the migrated value of the pre-v18 switch; never offered.
 */
export type TradeDateBasis = 'settlement' | 'trade' | 'settlement-rate-only';

/**
 * Limit of the foreign dividend tax credit (art. 30a ust. 9 updof): the treaty
 * rate (KIS 709525), or 19% as the provision is written (NSA II FSK 1171/22,
 * KIS 666421).
 */
export type DividendCreditCap = 'treaty' | 'domestic19';

/**
 * Whether borrow fees of closed shorts are a cost: `deduct` under art. 24 ust.
 * 13-14 updof, `exclude` for shorts outside that regime (KIS 496960).
 */
export type ShortBorrowFees = 'deduct' | 'exclude';

/**
 * Answer to "did you already declare these sales in last year's return?" for
 * sales executed in the previous year whose tax date falls in this one.
 */
export type BoundarySales = 'previous-year' | 'this-year';

export interface CalculationOptions {
  tradeDateBasis: TradeDateBasis;
  dividendCreditCap: DividendCreditCap;
  shortBorrowFees: ShortBorrowFees;
  reduceAdrFeesFromDividends: boolean;
  /** Absent until the user answers. */
  boundarySales?: BoundarySales | undefined;
}

/** Problems that keep the form a draft until the user acts on them. */
export type DraftNoticeCode =
  | 'merger-unclassified'
  | 'merger-value-missing'
  | 'split-ratio-invalid'
  | 'boundary-sales-undecided'
  | 'basis-switch-gap'
  | 'boundary-sales-doubled'
  | 'boundary-sales-missing'
  | 'reversal-ambiguous'
  | 'carry-in-date-conflict'
  | 'country-conflict'
  | 'credit-country-unknown'
  | 'currency-unsupported'
  | 'polish-dividend'
  | 'sale-tax-suspected';

/** Facts worth showing that do not block copying the form. */
export type InfoNoticeCode =
  | 'boundary-sales-excluded'
  | 'boundary-sales-counted'
  | 'settles-next-year'
  | 'settlement-estimated-year-end'
  | 'check-previous-december'
  | 'borrow-fee-unallocated'
  | 'merger-cash-mismatch'
  | 'merger-neutral-repeated'
  | 'nbp-table-b'
  | 'other-costs-after-year'
  | 'other-costs-without-sales'
  | 'polish-dividend-withheld'
  | 'refund-add-back-assumed'
  | 'skipped-rows';

export type NoticeCode = DraftNoticeCode | InfoNoticeCode;

/** One affected row of a notice; only the fields that apply are set. */
export interface CalculationNoticeDetail {
  /** What the row is, in a notice that lists rows of different kinds. */
  role?: 'reversal' | 'possible-original' | undefined;
  symbol?: string | undefined;
  isin?: string | undefined;
  account?: string | undefined;
  /** Execution, payment or posting date of the row. */
  date?: Date | undefined;
  taxDate?: Date | undefined;
  quantity?: number | undefined;
  /** Amount in `currency`. */
  amount?: number | undefined;
  currency?: string | undefined;
  amountPln?: number | undefined;
}

/** A finding of the calculation, stored with its result. */
export interface CalculationNotice {
  code: NoticeCode;
  severity: 'draft' | 'info';
  count: number;
  /**
   * Affected symbols; for `nbp-table-b` and `currency-unsupported` the
   * currencies.
   */
  symbols?: string[] | undefined;
  /** Affected rows, for notices that list them. */
  details?: CalculationNoticeDetail[] | undefined;
}

// ---------------------------------------------------------------------------
// Parsed data (from broker CSV)
// ---------------------------------------------------------------------------

/**
 * Origin tag attached to a parsed trade. Defaults to `'trade'` (regular broker
 * transaction) when omitted. Parsers that produce synthetic lots from
 * employee-share-purchase programs set `'espp'`; parsers that produce synthetic
 * lots from restricted stock unit plans set `'rsu'`. Both keep the buy + sell
 * legs visible and tagged in the output.
 */
export type TradeSource = 'trade' | 'espp' | 'rsu';

/**
 * Tax regime of employee-incentive shares (RSU / ESPP), chosen per lot.
 *
 * - `qualifying` — programme of the company or its parent under a shareholders'
 *   resolution (art. 24 ust. 11-12b updof): no income at acquisition, the cost
 *   on sale is the price actually paid.
 * - `taxed-at-acquisition` — the vest / purchase was taxed as income (e.g.
 *   PIT-11): the cost on sale is the price paid plus the income already taxed
 *   (art. 23 ust. 1 pkt 38 updof).
 */
export type IncentiveRegime = 'qualifying' | 'taxed-at-acquisition';

/** Employee-incentive data of a buy lot; see {@link IncentiveRegime}. */
export interface TradeIncentive {
  /** Absent until the user chooses; the lot's cost is then flagged missing. */
  regime?: IncentiveRegime | undefined;
  /**
   * Income already taxed at acquisition, total for the lot in PLN. When absent
   * it is derived from `fmvPerShare`.
   */
  taxedIncomePln?: number | undefined;
  /** Fair market value per share at vest / purchase, in the trade currency. */
  fmvPerShare?: number | undefined;
}

/** Raw trade from broker statement */
export interface Trade {
  symbol: string;
  isin?: string | undefined;
  currency: string;
  datetime: Date;
  /**
   * Settlement date reported by the broker or entered by the user, never before
   * the trade day. Absent = estimated where it is needed.
   */
  settlementDate?: Date | undefined;
  quantity: number;
  price: number;
  proceeds: number;
  commission: number;
  commissionCurrency: string;
  type: 'buy' | 'sell';
  /**
   * Broker-reported position effect (IBKR Trades `Code`: O = opening, C =
   * closing). A sell marked `open` starts a short position; a buy marked
   * `close` covers one. `close-open` closes the whole position and opens the
   * opposite one with the rest. Absent when the broker/row does not say.
   */
  positionEffect?: 'open' | 'close' | 'close-open' | undefined;
  /** Origin of this trade; absent means regular trade. */
  source?: TradeSource | undefined;
  /**
   * Optional lot partition key. When set, FIFO treats this trade as living in a
   * separate queue keyed by (symbol|isin, lotId), bypassing the global
   * per-security FIFO. Used by IBI ESPP where each order pairs a specific
   * grant-purchase with its own sell — grants can be bought and sold in any
   * interleaving, so commingling them through a single FIFO queue mis-
   * allocates per-transaction P&L even though the annual tax total is the same.
   * Parsers that don't populate this field leave `lotKey` at its default
   * symbol/ISIN value.
   */
  lotId?: string | undefined;
  /** Employee-incentive regime of an RSU / ESPP buy lot. Not indexed. */
  incentive?: TradeIncentive | undefined;
  /**
   * Optional plan identifier (e.g. "MNDY ESPP"). Audit metadata; no effect on
   * tax computation. Currently set only by the IBI parsers.
   */
  plan?: string | undefined;
  /**
   * Securities account the row belongs to, formatted `<brokerId>:<id>` (art. 24
   * ust. 10 updof requires FIFO per account). Absent on legacy rows.
   */
  account?: string | undefined;
  /**
   * Foreign tax paid on this sale, in the trade currency (>= 0, sells only).
   * User claim; creditable only up to the treaty and art. 30b ust. 5a limits.
   */
  foreignTax?: number | undefined;
  /**
   * Payment date of `foreignTax`. Its D-1 NBP rate converts the tax (art. 11a
   * ust. 3 updof). Defaults to the date the sell's own rate uses.
   */
  foreignTaxDate?: Date | undefined;
}

/** Raw dividend income */
export interface RawDividend {
  symbol: string;
  isin?: string | undefined;
  currency: string;
  date: Date;
  /** Signed amount: positive = dividend paid, negative = reversal/correction. */
  amount: number;
  /**
   * Instrument is an ADR (broker `Type` column); its source state is the
   * issuer's.
   */
  isAdr?: boolean | undefined;
  /**
   * Issuer country (ISO alpha-2) read from the broker's WHT description, ADRs
   * only.
   */
  adrCountry?: string | undefined;
  /**
   * 'payment-in-lieu' for substitute payments on lent shares; absent =
   * ordinary.
   */
  kind?: PaymentKind | undefined;
}

export type PaymentKind = 'dividend' | 'payment-in-lieu';

/** What a withholding row was charged on; see {@link RawWithholdingTax}. */
export type WithholdingPurpose = 'dividend' | 'sale';

/** Raw withholding tax (on dividends, unless `purpose` says otherwise) */
export interface RawWithholdingTax {
  symbol: string;
  isin?: string | undefined;
  currency: string;
  date: Date;
  /** Signed amount: negative = tax withheld, positive = refund/reversal. */
  amount: number;
  kind?: PaymentKind | undefined;
  /** Source state (ISO alpha-2) from the broker's "- XX Tax" description suffix. */
  taxCountry?: string | undefined;
  /**
   * Known from the broker's description or set by the user. `sale` rows are
   * never credited against a dividend. Absent = not known.
   */
  purpose?: WithholdingPurpose | undefined;
}

/**
 * Tax treatment of a merger, chosen by the user.
 *
 * - `neutral` — art. 24 ust. 8 updof, only if ust. 8da is met and ust. 8db does
 *   not apply, or a 1:1 replacement within one issuer (KIS 718309).
 * - `taxable` — art. 24 ust. 5 pkt 6 and 7a, art. 22 ust. 1ga, art. 30a ust. 1
 *   pkt 4 updof.
 */
export type MergerTreatment = 'neutral' | 'taxable';

/** Corporate action */
export interface CorporateAction {
  type: 'stock-split' | 'merger' | 'transfer';
  /**
   * Securities account the row belongs to, formatted `<brokerId>:<id>` (art. 24
   * ust. 10 updof requires FIFO per account). Absent on legacy rows. A
   * `transfer` has no single account: see `fromAccount` / `toAccount`.
   */
  account?: string | undefined;
  symbol: string;
  isin?: string | undefined;
  datetime: Date;
  // Stock split fields (a transfer stores 1 / 1)
  numerator: number;
  denominator: number;
  // Transfer fields (only when type === 'transfer'): `quantity` shares of the
  // instrument move from `fromAccount` to `toAccount` at `datetime`. Not a
  // disposal: lots keep their cost and acquisition date.
  fromAccount?: string | undefined;
  toAccount?: string | undefined;
  quantity?: number | undefined;
  // Merger fields (only when type === 'merger')
  targetSymbol?: string | undefined;
  targetIsin?: string | undefined;
  conversionRatio?: number | undefined;
  cashPerShare?: number | undefined;
  cashCurrency?: string | undefined;
  /**
   * Total cash received from merger (in original currency, from CSV Proceeds
   * column)
   */
  cashTotalProceeds?: number | undefined;
  /** FMV of new shares received (in original currency, from CSV Value column) */
  newSharesValue?: number | undefined;
  /** Absent until the user chooses. */
  mergerTreatment?: MergerTreatment | undefined;
}

/**
 * How the acquisition cost of a carry-in position was established.
 *
 * - `user` — cost entered by the user (`costBasis` + `currency`, or
 *   `costBasisPln`).
 * - `zero-confirmed` — user explicitly confirmed cost 0 (e.g. RSU / incentive
 *   program shares not taxed at vesting, art. 24 ust. 11-12b updof).
 * - `missing` — no cost known yet; the result is flagged as not final.
 */
export type CarryInCostBasisSource = 'user' | 'zero-confirmed' | 'missing';

/**
 * Open position carried in from a prior year (shares bought earlier, sold now).
 * Its acquisition cost is deductible in the year of sale (art. 23 ust. 1 pkt 38
 * with art. 30b ust. 2 pkt 1 updof) — it was never "claimed" in the purchase
 * year.
 *
 * `quantity` is the position held at the end of `year`.
 */
export interface CarryInPosition {
  symbol: string;
  isin?: string | undefined;
  quantity: number;
  year: number;
  /** Real acquisition date: drives FIFO ordering and the NBP rate date. */
  acquisitionDate?: Date | undefined;
  /** Total cost for `quantity` in `currency`, including commission. */
  costBasis?: number | undefined;
  /** ISO currency code of `costBasis` ('PLN' allowed). */
  currency?: string | undefined;
  /** Optional manual PLN total cost override (skips the FX lookup). */
  costBasisPln?: number | undefined;
  costBasisSource?: CarryInCostBasisSource | undefined;
  /**
   * Securities account the row belongs to, formatted `<brokerId>:<id>` (art. 24
   * ust. 10 updof requires FIFO per account). Absent on legacy rows.
   */
  account?: string | undefined;
}

/** Carry-in position with its acquisition cost resolved to PLN. */
export interface EnrichedCarryInPosition extends CarryInPosition {
  /** Total PLN cost for `quantity` (0 when missing or rate unavailable). */
  costPln: number;
  rateUnavailable: boolean;
  /** True when no cost was entered and zero cost was not confirmed. */
  costMissing: boolean;
}

/**
 * How a prior-year loss is deducted (art. 9 ust. 3 updof): `half` — at most 50%
 * of the loss per year (pkt 1); `one-off` — up to PLN 5m once, the rest by the
 * 50% rule (pkt 2, losses from 2019 on).
 */
export type LossDeductionMethod = 'half' | 'one-off';

/**
 * A capital-loss carried in from a prior tax year.
 *
 * Per art. 9 ust. 3 updof, a loss reported in year `year` may be deducted from
 * gains in the next 5 tax years, within the limit of its
 * {@link LossDeductionMethod}.
 *
 * - `totalLossPln` — the original loss amount reported on PIT-38 poz29 for
 *   `year`.
 * - `alreadyDeductedPln` — cumulative amount already deducted in prior years
 *   (across all sessions). Used to track the residual available for the current
 *   calculation.
 */
export interface PriorYearLoss {
  year: number;
  totalLossPln: number;
  alreadyDeductedPln: number;
  /** Absent = `half`. */
  method?: LossDeductionMethod | undefined;
  /** The one-off deduction of this loss was already used in an earlier year. */
  oneOffUsed?: boolean | undefined;
}

/** Transaction fee from broker (e.g. French transaction tax) */
export interface TransactionFee {
  symbol: string;
  isin?: string | undefined;
  currency: string;
  datetime: Date;
  amount: number;
  description: string;
  /** Securities account, formatted `<brokerId>:<id>`; absent when not known. */
  account?: string | undefined;
}

/**
 * Deductible cost not tied to one trade, entered by the user (PIT-38 poz. 23).
 * `margin-interest`: art. 23 ust. 1 pkt 38b updof. `account-fee` and
 * `market-data`: KIS 716620, which refused software and VPS costs.
 */
export interface OtherCost {
  kind: 'margin-interest' | 'account-fee' | 'market-data';
  date: Date;
  currency: string;
  /** Positive amount paid. */
  amount: number;
  note?: string | undefined;
}

/** Raw credit interest from broker statement (art. 30a ust. 1 pkt 3) */
export interface RawCreditInterest {
  currency: string;
  date: Date;
  amount: number;
  description: string;
}

/** Values a translated warning text needs. */
export type WarningParams = Record<string, string | number>;

/** Warning collected during parsing (non-fatal) */
export interface ParseWarning {
  line: number;
  section: string;
  message: string;
  /** Set for warnings the import UI reports in its own words. */
  kind?: 'sell-to-cover' | undefined;
  /** Vest details of a `sell-to-cover` warning. */
  sellToCover?: SellToCoverDetail | undefined;
  /** Stable code for translating the warning on display. */
  code?: string | undefined;
  params?: WarningParams | undefined;
}

/** A vest where the broker sold or withheld shares for taxes. */
export interface SellToCoverDetail {
  symbol: string;
  date: Date;
  /** Shares sold or withheld (not in the imported net quantity). */
  shares: number;
}

/** Classification of a CSV row that the parser intentionally skipped. */
export type SkippedRowKind = 'known-unsupported' | 'unknown' | 'parse-failure';

/**
 * A single CSV row that was skipped by the parser, retained for post-import
 * inspection. In-memory only (lost on page reload).
 */
export interface SkippedRow {
  section: string;
  kind: SkippedRowKind;
  /** 1-based line number in the CSV as fed to the parser. */
  line: number;
  assetCategory?: string | undefined;
  currency?: string | undefined;
  symbol?: string | undefined;
  /** Raw datetime string as it appeared in the CSV. */
  datetime?: string | undefined;
  description?: string | undefined;
  /** Exact raw CSV line, verbatim. */
  rawLine: string;
}

/** Persistent summary of skipped rows grouped by section and kind. */
export interface ImportWarning {
  section: string;
  kind: SkippedRowKind;
  rowCount: number;
  /** English text; the only one older imports stored. */
  message: string;
  /** Stable code for translating the warning on display. */
  code?: string | undefined;
  params?: WarningParams | undefined;
}

/** Result of parsing a single broker CSV file */
export interface ParsedStatement {
  broker: string;
  brokerCountry?: string | undefined;
  year: number;
  trades: Trade[];
  dividends: RawDividend[];
  withholdingTaxes: RawWithholdingTax[];
  corporateActions: CorporateAction[];
  carryInPositions: CarryInPosition[];
  transactionFees: TransactionFee[];
  creditInterests: RawCreditInterest[];
  symbolToIsin: Map<string, string>;
  warnings: ParseWarning[];
  skippedRows: SkippedRow[];
}

// ---------------------------------------------------------------------------
// Enriched data (after NBP rate lookup + FIFO calculation)
// ---------------------------------------------------------------------------

/** Trade with PLN conversion and FIFO cost basis */
export interface TradeResult {
  symbol: string;
  datetime: Date;
  type: 'buy' | 'sell';
  source: TradeSource | 'corporate-action';
  quantity: number;
  price: number;
  proceeds: number;
  commission: number;
  currency: string;
  exchangeRate: number;
  proceedsPln: number;
  costPln: number;
  /** Sell commission in PLN, already included in costPln (unset for non-sells). */
  sellCommissionPln?: number | undefined;
  /** Cover buy commission in PLN, already included in costPln; set with `short`. */
  coverCommissionPln?: number | undefined;
  gainLossPln: number;
  rateUnavailable: boolean;
  /** A FIFO lot consumed by this sell had no NBP rate; its cost was counted as 0. */
  costRateUnavailable?: boolean | undefined;
  country: string;
  /** Pre-LCF per-trade tax: max(gainLossPln, 0) * 0.19. Display-only. */
  taxPln: number;
  /** Foreign tax paid on this trade in PLN (default 0). */
  foreignTaxPln: number;
  /** Foreign tax paid in original currency (default 0). */
  foreignTaxOriginal: number;
  /** Sell consumed a carry-in lot with no known acquisition cost. */
  costBasisMissing?: boolean | undefined;
  /**
   * True when this sell result closes a short position (opening sell matched
   * with a cover buy). `datetime` is the cover date (art. 24 ust. 13 updof),
   * `proceedsPln` came from the opening sale and `costPln` from the cover.
   */
  short?: boolean | undefined;
  /** Opening sale date of a closed short position; set with `short`. */
  openedAt?: Date | undefined;
  /** See {@link EnrichedTrade.taxDate}. */
  taxDate?: Date | undefined;
  /** `taxDate` is an estimated settlement date. */
  taxDateEstimated?: boolean | undefined;
}

/** Warning on a dividend result */
export type DividendWarning =
  | {
      kind: 'wht-lapse';
    }
  | {
      kind: 'unknown-country';
    }
  | {
      /** Payment in lieu: withholding above the treaty rate is not credited. */
      kind: 'pil-excess-not-credited';
    }
  | {
      /** Payment in lieu is a substitute payment, not an issuer dividend. */
      kind: 'pil-substitute';
    }
  | {
      /** ADR rows disagree on the issuer country; ISIN country used instead. */
      kind: 'adr-country-conflict';
    }
  | {
      /** Dividend rows for one event net below 0; amount floored to 0. */
      kind: 'net-negative';
    }
  | {
      /** WHT refunds exceed withholding for one event; WHT floored to 0. */
      kind: 'wht-net-refund';
    }
  | {
      /**
       * A reversal or refund posted on `reversalDate` was netted into this
       * event. Across years the earlier return may need a correction (art. 81
       * OP).
       */
      kind: 'reversed-later';
      reversalDate: string;
      crossYear: boolean;
    }
  | {
      /** Info row: reverses a payment from an earlier period. */
      kind: 'reverses-prior-year';
      originalDate: string;
    }
  | {
      /** WHT posted on `whtDate` was attached to this event by symbol. */
      kind: 'wht-matched-by-symbol';
      whtDate: string;
    }
  | {
      /**
       * Withholding with no dividend to attach to; credited as 0.
       * `likelySaleTax`: a same-symbol sale is within days (US §1446(f)).
       */
      kind: 'wht-unmatched';
      likelySaleTax?: boolean;
    }
  | {
      /** WHT refunded on `refundDate` in a later year; see the add-back there. */
      kind: 'wht-refunded-later';
      refundDate: string;
    }
  | {
      /**
       * Info row: a refund of earlier-year WHT adds back the credit (art. 45
       * ust. 3a).
       */
      kind: 'wht-refund-add-back';
      originalDate: string;
    }
  | {
      /**
       * Info row: a WHT refund with no withholding or dividend in the data. A
       * credit taken for it in an earlier year must be added back (art. 45 ust.
       * 3a); the earlier year's statement can be imported instead.
       */
      kind: 'wht-refund-unmatched';
    }
  | {
      /**
       * Info row: a dividend from Poland whose payer withheld the tax. It is
       * not declared (art. 45 ust. 3 and 3b updof).
       */
      kind: 'polish-tax-withheld';
    };

/** Dividend with PLN conversion and matched withholding */
export interface DividendResult {
  symbol: string;
  currency: string;
  date: Date;
  /** Dividend amount used as the Polish tax base after optional adjustments. */
  amountOriginal: number;
  withholdingTaxOriginal: number;
  /**
   * ADR/GDR fees subtracted from the dividend base when the compatibility
   * setting is enabled.
   */
  adrFeeOriginal?: number | undefined;
  adrFeePln?: number | undefined;
  amountPln: number;
  /**
   * Part of `amountPln` that is merger income (art. 24 ust. 5 pkt 6 and 7a
   * updof), not a dividend; the rest was paid on the same day. Absent on rows
   * without merger income.
   */
  mergerIncomePln?: number | undefined;
  withholdingTaxPln: number;
  exchangeRate: number;
  rateUnavailable: boolean;
  country: string;
  /**
   * Obtained in Poland: `taxToPayPln` belongs in poz. 46 (art. 45 ust. 3b
   * updof), and nothing in poz. 47-49, which are for income from abroad.
   */
  isDomestic?: boolean | undefined;
  /** Resolved treaty cap rate at calc time (e.g. 0.15 for US). */
  creditCapRate: number;
  /**
   * Treaty-capped deductible withholding: min(withholdingTaxPln, amountPln *
   * creditCapRate).
   */
  deductibleWithholdingPln: number;
  /** Gross PL tax on this dividend: amountPln * 0.19. */
  taxPlnGross: number;
  /** Net tax to pay: max(taxPlnGross - deductibleWithholdingPln, 0). */
  taxToPayPln: number;
  /**
   * Credit taken in an earlier year that a refund received in this one adds
   * back (art. 45 ust. 3a updof), PLN. Set on info rows only.
   */
  addBackPln?: number | undefined;
  /**
   * Info row: carries a warning (and maybe an add-back), no income. Excluded
   * from counts and withholding totals. On unmatched-WHT rows the withholding
   * fields show the absolute net of the in-period rows (a refund shows its
   * amount).
   */
  isInfo?: boolean | undefined;
  warnings?: DividendWarning[] | undefined;
}

/** Credit interest result after tax calculation (art. 30a ust. 1 pkt 3) */
export interface CreditInterestResult {
  currency: string;
  date: Date;
  description: string;
  amountOriginal: number;
  amountPln: number;
  exchangeRate: number;
  fxDate: string;
  rateUnavailable: boolean;
  taxPlnGross: number;
  foreignTaxOriginal: number;
  foreignTaxPln: number;
  foreignTaxExchangeRate: number;
}

/**
 * Per-country PIT/ZG attachment fields.
 *
 * PIT-38 attachments use PIT/ZG section C.3 for income and foreign tax under
 * art. 30b. Foreign dividends are art. 30a flat-rate income and stay in PIT-38
 * section G by default. They are included here only when the session's
 * `showDividendsInPitZg` compatibility setting is enabled.
 */
export interface PitZgFields {
  country: string;
  countryNamePl: string;

  /**
   * Whether the attachment must be filed: only when foreign tax on capital
   * gains is credited (art. 30b ust. 5a/5b updof). Otherwise no foreign tax on
   * gains is recorded and the row is informational.
   */
  required: boolean;
  /**
   * Foreign tax on gains that can be credited (art. 30b ust. 5a cap); 0 = not
   * required.
   */
  creditableForeignTaxPln?: number | undefined;

  // Capital gains / share income (PIT/ZG C.3, present for sell trades)
  proceedsPln?: number | undefined;
  costPln?: number | undefined;
  gainPln?: number | undefined;
  lossPln?: number | undefined;
  tradeForeignTaxPln?: number | undefined;

  // Optional dividend compatibility section
  dividendIncomePln?: number | undefined;
  dividendForeignTaxPln?: number | undefined;
  deductibleDividendTaxPln?: number | undefined;
}

/** Aggregated tax summary for a year */
export interface TaxSummary {
  year: number;
  totalProceedsPln: number;
  totalCostPln: number;
  capitalGainPln: number;
  capitalGainTaxPln: number;
  totalDividendsPln: number;
  totalWithholdingPln: number;
  totalDeductibleWithholdingPln: number;
  dividendTaxOwedPln: number;
  /**
   * Credit from earlier years added back by WHT refunds received this year
   * (art. 45 ust. 3a updof). Included in `dividendTaxOwedPln`.
   */
  totalDividendAddBackPln?: number | undefined;
  /** Merger income included in `totalDividendsPln`. */
  totalMergerIncomePln?: number | undefined;
  /** Its part taxed in poz. 46: from companies in Poland. */
  domesticMergerIncomePln?: number | undefined;
  totalCreditInterestPln: number;
  totalCreditInterestForeignTaxPln: number;
  /**
   * Capital gain after prior-year loss deduction: max(gain - lcfDeducted, 0),
   * where lcfDeducted is the PIT-38 poz. 30 value (computed from poz. 28).
   */
  capitalGainAfterLcfPln: number;
  /** Post-LCF capital gain tax (raw, unrounded): capitalGainAfterLcfPln * 0.19. */
  capitalGainTaxPostLcfPln: number;
  /**
   * Number of trade, dividend and credit-interest results with a missing NBP
   * rate.
   */
  missingRateCount: number;
  /**
   * Number of in-period trade results (sells / merger cash) that consumed a
   * carry-in lot whose acquisition cost is unknown (counted as 0).
   */
  missingCostCount: number;
  /**
   * Number of carry-in snapshots that contradict the imported history (it
   * implies more shares than the broker reported). They are skipped, so the
   * holdings may contain shares that no longer exist.
   */
  inconsistentCarryInCount: number;
  /**
   * Instruments with rows that have no account while the session has several
   * accounts and the instrument is also held in an assigned account: FIFO per
   * account may be wrong.
   */
  unassignedOverlapCount: number;
  /**
   * Buy trades marked as closing a short whose opening sale is missing from the
   * imported history: their proceeds (the opening sale) are unknown, so the
   * form is a draft.
   */
  unmatchedShortCoverCount: number;
  /**
   * Short positions open when their instrument merged in the tax year. Their
   * result is not calculated, so the form is a draft.
   */
  mergedShortCount: number;
  /** Options this result was calculated with. */
  options?: CalculationOptions | undefined;
  notices?: CalculationNotice[] | undefined;
}

/**
 * Valid position numbers on the PIT-38(18) form. Gaps (32, 42) are tax-rate
 * display rows — not stored as fields.
 */
export type Pit38Position =
  // Section C — Capital gains/losses (art. 30b ust. 1)
  | 20 // PIT-8C proceeds
  | 21 // PIT-8C costs
  | 22 // Other proceeds (foreign broker)
  | 23 // Other costs (foreign broker)
  | 24 // Exempt proceeds (art. 21.1.105a)
  | 25 // Exempt costs
  | 26 // Total proceeds (Razem)
  | 27 // Total costs (Razem)
  | 28 // Gain (dochod)
  | 29 // Loss (strata)
  // Section D — Tax calculation (art. 30b ust. 1)
  | 30 // Prior year losses
  | 31 // Tax base (podstawa)
  | 33 // Tax amount (podatek)
  | 34 // Foreign tax paid on capital gains
  | 35 // Tax due (podatek nalezny)
  // Section E — Crypto (art. 30b ust. 1a) — placeholders
  | 36 // Crypto proceeds
  | 37 // Crypto costs (current year)
  | 38 // Crypto costs (prior years)
  | 39 // Crypto gain
  | 40 // Crypto undeducted costs
  // Section F — Crypto tax (art. 30b ust. 1a) — placeholders
  | 41 // Crypto tax base
  | 43 // Crypto tax amount
  | 44 // Crypto foreign tax paid
  | 45 // Crypto tax due
  // Section G — Payment summary
  | 46 // Flat-rate tax not withheld by a payer (art. 29, 30, 30a)
  | 47 // Foreign dividend tax (art. 30a ust. 1 pkt 1-5)
  | 48 // Foreign tax paid on dividends
  | 49 // Difference (poz47 - poz48)
  | 50 // Advance payments by payers
  | 51 // TAX TO PAY
  | 52 // OVERPAYMENT
  // Section H — Monthly flat-rate tax (art. 44 ust. 1b) — placeholders
  | 53
  | 54
  | 55
  | 56
  | 57
  | 58
  | 59
  | 60
  | 61
  | 62
  | 63
  | 64
  // Section I — Art. 45 ust. 3c — placeholder
  | 65;

/** Direct mapping to PIT-38(18) form fields. Key = position number on the form. */
export type Pit38Fields = Record<Pit38Position, number>;

// ---------------------------------------------------------------------------
// Tax period
// ---------------------------------------------------------------------------

export interface TaxPeriod {
  year: number;
  from: Date;
  to: Date;
}

// ---------------------------------------------------------------------------
// Enriched data (with pre-resolved exchange rates from service layer)
// ---------------------------------------------------------------------------

/** Trade with pre-resolved exchange rate */
export interface EnrichedTrade extends Trade {
  exchangeRate: number;
  /**
   * NBP rate of the vest / purchase date itself, for valuing income taxed at
   * acquisition. Set when `exchangeRate` is a settlement-date rate; falls back
   * to `exchangeRate` (which is then the vest-date rate itself).
   */
  incomeExchangeRate?: number | undefined;
  /**
   * The vest-date rate was required (settlement-date rates on) but could not be
   * fetched; `incomeExchangeRate` is unset and must not fall back.
   */
  incomeRateUnavailable?: boolean | undefined;
  commissionExchangeRate: number;
  /** NBP rate for `foreignTax` (art. 11a ust. 3); set only when it is > 0. */
  foreignTaxExchangeRate?: number | undefined;
  rateUnavailable: boolean;
  /**
   * Date that decides rate and tax year. Absent = `datetime` (trade-date basis,
   * RSU / ESPP vests).
   */
  taxDate?: Date | undefined;
  /** `taxDate` is an estimated settlement date. */
  taxDateEstimated?: boolean | undefined;
}

/** Dividend with pre-resolved exchange rate */
export interface EnrichedRawDividend extends RawDividend {
  exchangeRate: number;
  rateUnavailable: boolean;
  /** Merger income that is taxed like a dividend, not a payment of one. */
  isMergerIncome?: boolean | undefined;
}

/** Withholding tax with pre-resolved exchange rate */
export interface EnrichedWithholdingTax extends RawWithholdingTax {
  exchangeRate: number;
  rateUnavailable: boolean;
}

/** Corporate action with pre-resolved exchange rate for cash component */
export interface EnrichedCorporateAction extends CorporateAction {
  cashExchangeRate: number;
  cashRateUnavailable: boolean;
}

/** Transaction fee with pre-resolved exchange rate */
export interface EnrichedTransactionFee extends TransactionFee {
  exchangeRate: number;
  rateUnavailable: boolean;
}

/** Other cost with pre-resolved exchange rate */
export interface EnrichedOtherCost extends OtherCost {
  exchangeRate: number;
  rateUnavailable: boolean;
}

/** Credit interest with pre-resolved exchange rate */
export interface EnrichedCreditInterest extends RawCreditInterest {
  exchangeRate: number;
  rateUnavailable: boolean;
}
