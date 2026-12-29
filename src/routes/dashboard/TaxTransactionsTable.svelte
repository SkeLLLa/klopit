<script lang="ts">
  import { AlertTriangle } from '@lucide/svelte';

  import {
    sumDividendTaxGross,
    sumDeductibleWithholding,
    sumDividendTaxToPay,
  } from '../../core/tax/aggregates.js';
  import { TAX_RATE, type DividendWarning } from '../../core/types.js';

  import type {
    TradeResultRecord,
    DividendResultRecord,
    CreditInterestResultRecord,
  } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { formatDatetime, formatDate } from '#lib/utils/format-date.js';
  import { formatPlnValue } from '#lib/utils/format-pln.js';
  import { mergeBadges, type WarningBadge } from '#lib/utils/merge-badges.js';
  import { pageHref } from '#lib/utils/page-href.js';

  let {
    tradeResults,
    dividendResults,
    creditInterestResults,
  }: {
    tradeResults: TradeResultRecord[];
    dividendResults: DividendResultRecord[];
    creditInterestResults: CreditInterestResultRecord[];
  } = $props();

  const TAX_PCT = TAX_RATE * 100;

  /** Badge, tooltip title and description for the cross-date matching warnings. */
  function matchingBadge(
    warning: DividendWarning,
    div: DividendResultRecord,
  ): WarningBadge | undefined {
    switch (warning.kind) {
      case 'reversed-later':
        return {
          badge: m.dividend_warning_reversed_later_badge(),
          title: m.dividend_warning_reversed_later_title(),
          description: warning.crossYear
            ? m.dividend_warning_reversed_later_cross_year_description({
                date: warning.reversalDate,
              })
            : m.dividend_warning_reversed_later_description({
                date: warning.reversalDate,
              }),
        };
      case 'reverses-prior-year':
        return {
          badge: m.dividend_warning_reverses_prior_year_badge(),
          title: m.dividend_warning_reverses_prior_year_title(),
          description: m.dividend_warning_reverses_prior_year_description({
            date: warning.originalDate,
          }),
        };
      case 'polish-tax-withheld':
        return {
          badge: m.dividend_warning_polish_tax_withheld_badge(),
          title: m.dividend_warning_polish_tax_withheld_title(),
          description: m.dividend_warning_polish_tax_withheld_description(),
        };
      case 'wht-matched-by-symbol':
        return {
          badge: m.dividend_warning_wht_matched_by_symbol_badge(),
          title: m.dividend_warning_wht_matched_by_symbol_title(),
          description: m.dividend_warning_wht_matched_by_symbol_description({
            date: warning.whtDate,
          }),
        };
      case 'wht-unmatched':
        return {
          badge: m.dividend_warning_wht_unmatched_badge(),
          title: m.dividend_warning_wht_unmatched_title(),
          description: warning.likelySaleTax
            ? m.dividend_warning_wht_unmatched_sale_description()
            : m.dividend_warning_wht_unmatched_description(),
        };
      case 'wht-refunded-later':
        return {
          badge: m.dividend_warning_wht_refunded_later_badge(),
          title: m.dividend_warning_wht_refunded_later_title(),
          description: m.dividend_warning_wht_refunded_later_description({
            date: warning.refundDate,
          }),
        };
      case 'wht-refund-add-back':
        return {
          badge: m.dividend_warning_wht_refund_add_back_badge(),
          title: m.dividend_warning_wht_refund_add_back_title(),
          description: m.dividend_warning_wht_refund_add_back_description({
            date: warning.originalDate,
            amount: formatPlnValue(div.addBackPln ?? 0),
          }),
        };
      case 'wht-refund-unmatched':
        return {
          badge: m.dividend_warning_wht_refund_unmatched_badge(),
          title: m.dividend_warning_wht_refund_unmatched_title(),
          description: m.dividend_warning_wht_refund_unmatched_description(),
        };
      default:
        return undefined;
    }
  }

  function matchingBadges(div: DividendResultRecord): WarningBadge[] {
    return mergeBadges({
      badges: (div.warnings ?? []).flatMap((w) => matchingBadge(w, div) ?? []),
    });
  }

  const sellTrades = $derived.by(() => {
    const out = tradeResults
      .filter((t) => t.type === 'sell' && t.source !== 'corporate-action')
      .map((t) => ({ trade: t, ts: t.datetime.getTime() }));
    out.sort((a, b) => a.ts - b.ts);
    return out.map((x) => x.trade);
  });

  const corporateActionTrades = $derived.by(() => {
    const out = tradeResults
      .filter((t) => t.type === 'sell' && t.source === 'corporate-action')
      .map((t) => ({ trade: t, ts: t.datetime.getTime() }));
    out.sort((a, b) => a.ts - b.ts);
    return out.map((x) => x.trade);
  });

  // Capital gains totals
  const tradeTotalProceeds = $derived(
    sellTrades.reduce((s, t) => s + t.proceedsPln, 0),
  );
  const tradeTotalCost = $derived(
    sellTrades.reduce((s, t) => s + t.costPln, 0),
  );
  const tradeTotalGainLoss = $derived(
    sellTrades.reduce((s, t) => s + t.gainLossPln, 0),
  );
  const tradeTotalTax = $derived(tradeTotalGainLoss * TAX_RATE);

  // Corporate action totals
  const caTotalProceeds = $derived(
    corporateActionTrades.reduce((s, t) => s + t.proceedsPln, 0),
  );
  const caTotalCost = $derived(
    corporateActionTrades.reduce((s, t) => s + t.costPln, 0),
  );
  const caTotalGainLoss = $derived(
    corporateActionTrades.reduce((s, t) => s + t.gainLossPln, 0),
  );
  const caTotalTax = $derived(caTotalGainLoss * TAX_RATE);

  // Dividend totals — cap deductible withholding per-dividend (art. 30a ust. 9)
  const divTotalAmount = $derived(
    dividendResults.reduce((s, d) => s + d.amountPln, 0),
  );
  const divTotalTaxPl = $derived(
    sumDividendTaxGross({ rows: dividendResults }),
  );
  const divTotalWithholding = $derived(
    dividendResults.reduce(
      (s, d) => (d.isInfo ? s : s + d.withholdingTaxPln),
      0,
    ),
  );
  const divTotalDeductible = $derived(
    sumDeductibleWithholding({ rows: dividendResults }),
  );
  const divTotalWithholdingPct = $derived(
    divTotalAmount > 0 ? (divTotalWithholding / divTotalAmount) * 100 : 0,
  );
  const divTotalDeductiblePct = $derived(
    divTotalAmount > 0 ? (divTotalDeductible / divTotalAmount) * 100 : 0,
  );
  const divTotalToPay = $derived(
    sumDividendTaxToPay({ rows: dividendResults }),
  );
  const divTotalToPayPct = $derived(
    divTotalAmount > 0 ? (divTotalToPay / divTotalAmount) * 100 : 0,
  );

  // Credit interest totals
  const ciTotalAmount = $derived(
    creditInterestResults.reduce((s, r) => s + r.amountPln, 0),
  );
  const ciTotalTax = $derived(
    creditInterestResults.reduce((s, r) => s + r.taxPlnGross, 0),
  );

  /** Text for the date that decides rate and year, when it is not the trade day. */
  function taxDateText(trade: TradeResultRecord): string | undefined {
    if (!trade.taxDate) return undefined;
    const date = formatDate(trade.taxDate);
    if (date === formatDate(trade.datetime)) return undefined;
    return trade.taxDateEstimated
      ? m.calc_tax_date_estimated({ date })
      : m.calc_tax_date({ date });
  }

  function formatPct(value: number): string {
    return `${value.toFixed(1)}%`;
  }
</script>

<div
  class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
>
  <h3 class="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
    {m.dash_tax_transactions()}
  </h3>

  <!-- Capital Gains Trades -->
  {#if sellTrades.length > 0}
    <section id="trades" class="scroll-mt-4">
      <h4
        class="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
      >
        {m.dash_capital_gains()}
      </h4>
      <div class="mb-6 overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead>
            <tr
              class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
            >
              <th class="px-3 py-2">{m.data_datetime()}</th>
              <th class="px-3 py-2">{m.data_symbol()}</th>
              <th class="px-3 py-2 text-right">{m.data_quantity()}</th>
              <th class="px-3 py-2 text-right">{m.dash_proceeds()} (PLN)</th>
              <th class="px-3 py-2 text-right">{m.dash_cost_basis()} (PLN)</th>
              <th class="px-3 py-2 text-right">
                {m.dash_tx_gain_loss()} (PLN)
              </th>
              <th class="px-3 py-2 text-right">
                {m.dash_tx_tax_pl()} ({formatPct(TAX_PCT)})
              </th>
              <th class="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {#each sellTrades as trade, i (trade.id ?? i)}
              {const taxOnTrade = $derived(trade.gainLossPln * TAX_RATE)}
              {const taxDate = $derived(taxDateText(trade))}
              <tr
                class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
              >
                <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                  {formatDatetime(trade.datetime)}
                  {#if taxDate}
                    <div class="text-xs text-slate-500 dark:text-slate-400">
                      {taxDate}
                    </div>
                  {/if}
                </td>
                <td
                  class="px-3 py-2 font-medium text-slate-900 dark:text-slate-100"
                >
                  {trade.symbol}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {trade.quantity}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {formatPlnValue(trade.proceedsPln)}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {formatPlnValue(trade.costPln)}
                  {#if trade.sellCommissionPln}
                    <div class="text-xs text-slate-500 dark:text-slate-400">
                      {m.dash_tax_sell_commission_included({
                        amount: formatPlnValue(trade.sellCommissionPln),
                      })}
                    </div>
                  {/if}
                  {#if trade.coverCommissionPln}
                    <div class="text-xs text-slate-500 dark:text-slate-400">
                      {m.dash_tax_cover_commission_included({
                        amount: formatPlnValue(trade.coverCommissionPln),
                      })}
                    </div>
                  {/if}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums {trade.gainLossPln >=
                  0
                    ? 'text-green-600 dark:text-green-400'
                    : 'text-red-600 dark:text-red-400'}"
                >
                  {formatPlnValue(trade.gainLossPln)}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums font-medium {taxOnTrade >=
                  0
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-red-600 dark:text-red-400'}"
                >
                  {formatPlnValue(taxOnTrade)}
                </td>
                <td class="px-3 py-2">
                  {#if trade.rateUnavailable}
                    {const rateHint = $derived(
                      trade.costRateUnavailable
                        ? m.dash_rate_missing_cost()
                        : m.dash_rate_unavailable(),
                    )}
                    <span
                      class="cursor-help"
                      title={rateHint}
                      aria-label={rateHint}
                    >
                      <AlertTriangle size={14} class="text-amber-500" />
                    </span>
                  {/if}
                  {#if trade.costBasisMissing}
                    <span
                      title={m.data_cost_status_missing()}
                      aria-label={m.data_cost_status_missing()}
                    >
                      <AlertTriangle size={14} class="text-red-500" />
                    </span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
          <tfoot>
            <tr
              class="border-t-2 border-slate-300 font-semibold dark:border-slate-600"
            >
              <td
                class="px-3 py-2 text-slate-900 dark:text-slate-100"
                colspan="3"
              >
                {m.dash_tx_total()}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(tradeTotalProceeds)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(tradeTotalCost)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums {tradeTotalGainLoss >=
                0
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-red-600 dark:text-red-400'}"
              >
                {formatPlnValue(tradeTotalGainLoss)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums {tradeTotalTax >= 0
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-red-600 dark:text-red-400'}"
              >
                {formatPlnValue(tradeTotalTax)}
              </td>
              <td class="px-3 py-2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  {/if}

  <!-- Corporate Actions -->
  {#if corporateActionTrades.length > 0}
    <h4
      class="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
    >
      {m.dash_corporate_actions()}
    </h4>
    <div class="mb-6 overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead>
          <tr
            class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
          >
            <th class="px-3 py-2">{m.data_datetime()}</th>
            <th class="px-3 py-2">{m.data_symbol()}</th>
            <th class="px-3 py-2 text-right">{m.dash_proceeds()} (PLN)</th>
            <th class="px-3 py-2 text-right">{m.dash_cost_basis()} (PLN)</th>
            <th class="px-3 py-2 text-right">{m.dash_tx_gain_loss()} (PLN)</th>
            <th class="px-3 py-2 text-right">
              {m.dash_tx_tax_pl()} ({formatPct(TAX_PCT)})
            </th>
            <th class="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {#each corporateActionTrades as trade, i (trade.id ?? i)}
            {const taxOnTrade = $derived(trade.gainLossPln * TAX_RATE)}
            <tr
              class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
            >
              <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                {formatDatetime(trade.datetime)}
              </td>
              <td
                class="px-3 py-2 font-medium text-slate-900 dark:text-slate-100"
              >
                {trade.symbol}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
              >
                {formatPlnValue(trade.proceedsPln)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
              >
                {formatPlnValue(trade.costPln)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums {trade.gainLossPln >= 0
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-red-600 dark:text-red-400'}"
              >
                {formatPlnValue(trade.gainLossPln)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums font-medium {taxOnTrade >=
                0
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-red-600 dark:text-red-400'}"
              >
                {formatPlnValue(taxOnTrade)}
              </td>
              <td class="px-3 py-2">
                {#if trade.rateUnavailable}
                  {const rateHint = $derived(
                    trade.costRateUnavailable
                      ? m.dash_rate_missing_cost()
                      : m.dash_rate_unavailable(),
                  )}
                  <span
                    class="cursor-help"
                    title={rateHint}
                    aria-label={rateHint}
                  >
                    <AlertTriangle size={14} class="text-amber-500" />
                  </span>
                {/if}
                {#if trade.costBasisMissing}
                  <span
                    title={m.data_cost_status_missing()}
                    aria-label={m.data_cost_status_missing()}
                  >
                    <AlertTriangle size={14} class="text-red-500" />
                  </span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr
            class="border-t-2 border-slate-300 font-semibold dark:border-slate-600"
          >
            <td
              class="px-3 py-2 text-slate-900 dark:text-slate-100"
              colspan="2"
            >
              {m.dash_tx_total()}
            </td>
            <td
              class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
            >
              {formatPlnValue(caTotalProceeds)}
            </td>
            <td
              class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
            >
              {formatPlnValue(caTotalCost)}
            </td>
            <td
              class="px-3 py-2 text-right tabular-nums {caTotalGainLoss >= 0
                ? 'text-green-600 dark:text-green-400'
                : 'text-red-600 dark:text-red-400'}"
            >
              {formatPlnValue(caTotalGainLoss)}
            </td>
            <td
              class="px-3 py-2 text-right tabular-nums {caTotalTax >= 0
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-red-600 dark:text-red-400'}"
            >
              {formatPlnValue(caTotalTax)}
            </td>
            <td class="px-3 py-2"></td>
          </tr>
        </tfoot>
      </table>
    </div>
  {/if}

  <!-- Dividends -->
  {#if dividendResults.length > 0}
    <section id="dividends" class="scroll-mt-4">
      <h4
        class="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
      >
        {dividendResults.some((d) => d.mergerIncomePln !== undefined)
          ? m.dash_dividend_merger_income()
          : m.dash_dividend_income()}
      </h4>
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead>
            <tr
              class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
            >
              <th class="px-3 py-2">{m.data_date()}</th>
              <th class="px-3 py-2">{m.data_symbol()}</th>
              <th class="px-3 py-2 text-right">{m.dash_tx_amount()} (PLN)</th>
              <th class="px-3 py-2 text-right">
                {m.dash_tx_tax_pl()} ({formatPct(TAX_PCT)})
              </th>
              <th class="px-3 py-2 text-right">{m.dash_tx_tax_abroad()}</th>
              <th class="px-3 py-2 text-right">
                {m.dash_tx_tax_abroad_capped()}
              </th>
              <th class="px-3 py-2 text-right">{m.dash_tx_tax_to_pay()}</th>
              <th class="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {#each dividendResults as div, i (div.id ?? i)}
              {const taxPl = $derived(div.taxPlnGross)}
              {const deductible = $derived(div.deductibleWithholdingPln)}
              {const taxToPay = $derived(div.taxToPayPln)}
              {const hasWhtLapse = $derived(
                div.warnings?.some((w) => w.kind === 'wht-lapse') ?? false,
              )}
              {const hasUnknownCountry = $derived(
                div.warnings?.some((w) => w.kind === 'unknown-country') ??
                  div.country === 'XX',
              )}
              {const hasAdrConflict = $derived(
                div.warnings?.some((w) => w.kind === 'adr-country-conflict') ??
                  false,
              )}
              {const hasPilExcess = $derived(
                div.warnings?.some(
                  (w) => w.kind === 'pil-excess-not-credited',
                ) ?? false,
              )}
              {const hasPilSubstitute = $derived(
                div.warnings?.some((w) => w.kind === 'pil-substitute') ?? false,
              )}
              {const hasNetNegative = $derived(
                div.warnings?.some((w) => w.kind === 'net-negative') ?? false,
              )}
              {const hasWhtNetRefund = $derived(
                div.warnings?.some((w) => w.kind === 'wht-net-refund') ?? false,
              )}
              {const warningText = $derived(
                hasWhtLapse
                  ? m.dividend_warning_wht_lapse_description()
                  : hasWhtNetRefund
                    ? m.dividend_warning_wht_net_refund_description()
                    : hasPilExcess
                      ? m.dividend_warning_pil_excess_description({
                          country: div.country,
                        })
                      : hasAdrConflict
                        ? m.dividend_warning_adr_country_conflict_description()
                        : hasUnknownCountry
                          ? m.dividend_warning_unknown_country_description()
                          : hasPilSubstitute
                            ? m.dividend_warning_pil_substitute_description({
                                country: div.country,
                              })
                            : undefined,
              )}
              {const badges = $derived(matchingBadges(div))}
              {const isUnmatched = $derived(
                div.warnings?.some(
                  (w) =>
                    w.kind === 'wht-unmatched' ||
                    w.kind === 'wht-refund-unmatched',
                ) ?? false,
              )}
              {const effectiveWithholdingPct = $derived(
                div.amountPln > 0
                  ? (div.withholdingTaxPln / div.amountPln) * 100
                  : 0,
              )}
              {const effectiveDeductiblePct = $derived(
                div.amountPln > 0 ? (deductible / div.amountPln) * 100 : 0,
              )}
              {const effectiveToPayPct = $derived(
                div.amountPln > 0 ? (taxToPay / div.amountPln) * 100 : 0,
              )}
              <tr
                class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50 {isUnmatched
                  ? 'italic text-slate-500 dark:text-slate-400'
                  : ''}"
              >
                <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                  {formatDate(div.date)}
                </td>
                <td
                  class="px-3 py-2 font-medium text-slate-900 dark:text-slate-100"
                >
                  {div.symbol}
                  {#if div.mergerIncomePln !== undefined}
                    {const mergerText = $derived(
                      m.dash_merger_income_description({
                        amount: formatPlnValue(div.mergerIncomePln),
                      }),
                    )}
                    <span
                      class="ml-1 cursor-help rounded bg-purple-100 px-1.5 py-0.5 text-xs font-normal not-italic text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                      title={mergerText}
                      aria-label="{m.dash_merger_income_badge()}: {mergerText}"
                    >
                      {m.dash_merger_income_badge()}
                    </span>
                  {/if}
                  {#each badges as b (b.badge)}
                    <span
                      class="ml-1 cursor-help rounded bg-amber-100 px-1.5 py-0.5 text-xs font-normal not-italic text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                      title={b.description}
                      aria-label="{b.title}: {b.description}"
                    >
                      {b.badge}
                    </span>
                  {/each}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {#if hasNetNegative}
                    <span
                      class="cursor-help text-amber-600 dark:text-amber-400"
                      title={m.dividend_warning_net_negative_description()}
                      aria-label={m.dividend_warning_net_negative_description()}
                    >
                      {formatPlnValue(div.amountPln)}
                    </span>
                  {:else}
                    {formatPlnValue(div.amountPln)}
                  {/if}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {isUnmatched ? '—' : formatPlnValue(taxPl)}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {#if hasWhtLapse}
                    <a
                      href={pageHref('/docs/ibkr/w8ben')}
                      class="cursor-help text-amber-600 underline decoration-dotted hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300"
                      title={warningText}
                      aria-label={warningText}
                    >
                      {formatPlnValue(div.withholdingTaxPln)}
                    </a>
                  {:else}
                    <span
                      class={
                        warningText
                          ? 'cursor-help text-amber-600 dark:text-amber-400'
                          : ''
                      }
                      title={warningText}
                      aria-label={warningText}
                    >
                      {formatPlnValue(div.withholdingTaxPln)}
                    </span>
                  {/if}
                  <span class="text-xs text-slate-400">
                    ({formatPct(effectiveWithholdingPct)})
                  </span>
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {formatPlnValue(deductible)}
                  <span class="text-xs text-slate-400">
                    ({formatPct(effectiveDeductiblePct)})
                  </span>
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100"
                >
                  {formatPlnValue(taxToPay)}
                  <span class="text-xs text-slate-400">
                    ({formatPct(effectiveToPayPct)})
                  </span>
                </td>
                <td class="px-3 py-2">
                  {#if div.rateUnavailable}
                    <span
                      class="cursor-help"
                      title={m.dash_rate_unavailable()}
                      aria-label={m.dash_rate_unavailable()}
                    >
                      <AlertTriangle size={14} class="text-amber-500" />
                    </span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
          <tfoot>
            <tr
              class="border-t-2 border-slate-300 font-semibold dark:border-slate-600"
            >
              <td
                class="px-3 py-2 text-slate-900 dark:text-slate-100"
                colspan="2"
              >
                {m.dash_tx_total()}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(divTotalAmount)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(divTotalTaxPl)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(divTotalWithholding)}
                <span class="text-xs text-slate-400">
                  ({formatPct(divTotalWithholdingPct)})
                </span>
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(divTotalDeductible)}
                <span class="text-xs text-slate-400">
                  ({formatPct(divTotalDeductiblePct)})
                </span>
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(divTotalToPay)}
                <span class="text-xs text-slate-400">
                  ({formatPct(divTotalToPayPct)})
                </span>
              </td>
              <td class="px-3 py-2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  {/if}

  <!-- Credit Interest -->
  {#if creditInterestResults.length > 0}
    <h4
      class="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
    >
      {m.dash_credit_interest()}
    </h4>
    <div class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead>
          <tr
            class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
          >
            <th class="px-3 py-2">{m.data_date()}</th>
            <th class="px-3 py-2">{m.data_currency()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_description()}</th>
            <th class="px-3 py-2 text-right">{m.dash_tx_amount()} (PLN)</th>
            <th class="px-3 py-2 text-right">
              {m.dash_tx_tax_pl()} ({formatPct(TAX_PCT)})
            </th>
            <th class="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {#each
            creditInterestResults as row (row.id ?? row.description + row.date)
          }
            <tr
              class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
            >
              <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                {formatDate(row.date)}
              </td>
              <td class="px-3 py-2 text-slate-700 dark:text-slate-300">
                {row.currency}
              </td>
              <td class="px-3 py-2 text-slate-700 dark:text-slate-300">
                {row.description}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
              >
                {formatPlnValue(row.amountPln)}
              </td>
              <td
                class="px-3 py-2 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100"
              >
                {formatPlnValue(row.taxPlnGross)}
              </td>
              <td class="px-3 py-2">
                {#if row.rateUnavailable}
                  <span
                    class="cursor-help"
                    title={m.dash_rate_unavailable()}
                    aria-label={m.dash_rate_unavailable()}
                  >
                    <AlertTriangle size={14} class="text-amber-500" />
                  </span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr
            class="border-t-2 border-slate-300 font-semibold dark:border-slate-600"
          >
            <td
              class="px-3 py-2 text-slate-900 dark:text-slate-100"
              colspan="3"
            >
              {m.dash_tx_total()}
            </td>
            <td
              class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
            >
              {formatPlnValue(ciTotalAmount)}
            </td>
            <td
              class="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100"
            >
              {formatPlnValue(ciTotalTax)}
            </td>
            <td class="px-3 py-2"></td>
          </tr>
        </tfoot>
      </table>
    </div>
  {/if}

  {#if
    sellTrades.length === 0 &&
    corporateActionTrades.length === 0 &&
    dividendResults.length === 0 &&
    creditInterestResults.length === 0
  }
    <p class="text-sm text-slate-500 dark:text-slate-400">
      {m.dash_no_income()}
    </p>
  {/if}
</div>
