<script lang="ts">
  import { TrendingUp, TrendingDown, Minus, Info } from '@lucide/svelte';

  import { TAX_RATE } from '../../core/types.js';

  import type { TaxSummaryRecord } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { formatPln } from '#lib/utils/format-pln.js';

  interface Props {
    taxSummary: TaxSummaryRecord;
    prevYearSummary?: TaxSummaryRecord | undefined;
    sellTradeCount: number;
    dividendCount: number;
    creditInterestCount: number;
  }

  let {
    taxSummary,
    prevYearSummary,
    sellTradeCount,
    dividendCount,
    creditInterestCount,
  }: Props = $props();

  const capitalGain = $derived(
    taxSummary.totalProceedsPln - taxSummary.totalCostPln,
  );

  const mergerIncome = $derived(taxSummary.totalMergerIncomePln ?? 0);

  const creditInterestTax = $derived(
    taxSummary.totalCreditInterestPln * TAX_RATE,
  );

  const taxOwed = $derived(
    taxSummary.capitalGainTaxPostLcfPln +
      taxSummary.dividendTaxOwedPln +
      creditInterestTax,
  );

  const prevCreditInterestTax = $derived(
    prevYearSummary
      ? (prevYearSummary.totalCreditInterestPln ?? 0) * TAX_RATE
      : 0,
  );

  const prevTaxOwed = $derived(
    prevYearSummary
      ? prevYearSummary.capitalGainTaxPostLcfPln +
          prevYearSummary.dividendTaxOwedPln +
          prevCreditInterestTax
      : undefined,
  );

  const pit38TaxToPay = $derived(taxSummary.pit38[51]);
  const taxOwedSubtitle = $derived.by(() => {
    const diff = Math.abs(pit38TaxToPay - taxOwed);
    if (diff >= 0.01) {
      return `PIT-38: ${formatPln(pit38TaxToPay)}`;
    }
    return '';
  });

  interface CardData {
    label: string;
    value: number;
    subtitle: string;
    color: 'blue' | 'green' | 'red' | 'amber';
    prevValue?: number | undefined;
    lowerIsBetter: boolean;
    info?: string | undefined;
  }

  const cards: CardData[] = $derived([
    {
      label: m.dash_tax_owed(),
      value: taxOwed,
      subtitle: taxOwedSubtitle,
      color: 'blue',
      prevValue: prevTaxOwed,
      lowerIsBetter: true,
      info: taxOwedSubtitle
        ? m.dash_tax_owed_pit38_difference_info()
        : undefined,
    },
    {
      label: m.dash_capital_gains(),
      value: capitalGain,
      subtitle: m.dash_from_trades({ count: String(sellTradeCount) }),
      color: capitalGain >= 0 ? 'green' : 'red',
      prevValue: prevYearSummary
        ? prevYearSummary.totalProceedsPln - prevYearSummary.totalCostPln
        : undefined,
      lowerIsBetter: false,
    },
    {
      label:
        mergerIncome > 0
          ? m.dash_dividend_merger_income()
          : m.dash_dividend_income(),
      value: taxSummary.totalDividendsPln,
      subtitle: [
        ...(dividendCount > 0 || mergerIncome <= 0
          ? [m.dash_from_dividends({ count: String(dividendCount) })]
          : []),
        ...(mergerIncome > 0
          ? [m.dash_from_mergers({ amount: formatPln(mergerIncome) })]
          : []),
      ].join(', '),
      color: 'green',
      prevValue: prevYearSummary?.totalDividendsPln,
      lowerIsBetter: false,
    },
    {
      label: m.dash_withholding_paid(),
      value: taxSummary.totalWithholdingPln,
      subtitle: m.dash_credited(),
      color: 'amber',
      prevValue: prevYearSummary?.totalWithholdingPln,
      lowerIsBetter: true,
    },
    {
      label: m.dash_credit_interest_income(),
      value: taxSummary.totalCreditInterestPln,
      subtitle: m.dash_from_interest({ count: String(creditInterestCount) }),
      color: 'green',
      prevValue: prevYearSummary?.totalCreditInterestPln,
      lowerIsBetter: false,
    },
  ]);

  const colorClasses: Record<string, string> = {
    blue: 'border-blue-200 dark:border-blue-800',
    green: 'border-emerald-200 dark:border-emerald-800',
    red: 'border-red-200 dark:border-red-800',
    amber: 'border-amber-200 dark:border-amber-800',
  };

  const valueColorClasses: Record<string, string> = {
    blue: 'text-blue-700 dark:text-blue-300',
    green: 'text-emerald-700 dark:text-emerald-300',
    red: 'text-red-700 dark:text-red-300',
    amber: 'text-amber-700 dark:text-amber-300',
  };
</script>

<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
  {#each cards as card (card.label)}
    <div
      class="rounded-lg border bg-white p-4 dark:bg-slate-900 {colorClasses[
        card.color
      ]}"
    >
      <div class="flex items-center gap-1.5">
        <p
          class="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400"
        >
          {card.label}
        </p>
        {#if card.info}
          <span
            class="inline-flex rounded-full text-slate-400 dark:text-slate-500"
            title={card.info}
            aria-label={card.info}
          >
            <Info size={13} />
          </span>
        {/if}
      </div>
      <p class="mt-1 text-2xl font-bold {valueColorClasses[card.color]}">
        {formatPln(card.value)}
      </p>
      {#if card.subtitle}
        <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {card.subtitle}
        </p>
      {/if}
      {#if card.prevValue !== undefined}
        {const delta = $derived(card.value - card.prevValue)}
        {const favorable = $derived(card.lowerIsBetter ? delta < 0 : delta > 0)}
        {const neutral = $derived(card.color === 'amber')}
        <p
          class="mt-1 flex items-center gap-1 text-xs {neutral
            ? 'text-slate-500 dark:text-slate-400'
            : favorable
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'}"
        >
          {#if delta > 0}
            <TrendingUp size={12} />
          {:else if delta < 0}
            <TrendingDown size={12} />
          {:else}
            <Minus size={12} />
          {/if}
          {m.dash_vs_year({
            delta: (delta >= 0 ? '+' : '') + formatPln(delta),
            year: String(taxSummary.year - 1),
          })}
        </p>
      {/if}
    </div>
  {/each}
</div>
