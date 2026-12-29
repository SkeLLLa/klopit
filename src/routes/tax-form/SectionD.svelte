<script lang="ts">
  import { AlertTriangle } from '@lucide/svelte';

  import {
    LOSS_PER_YEAR_CAP,
    type ApplyLossCarryForwardResult,
    type LossDeductionEntry,
  } from '../../core/tax/loss-carry-forward.js';
  import type { Pit38Fields } from '../../core/types.js';
  import FormField from './FormField.svelte';
  import SectionHeader from './SectionHeader.svelte';

  import { m } from '#lib/paraglide/messages.js';
  import { formatPlnValue } from '#lib/utils/format-pln.js';
  import { DOCS } from '#lib/utils/tax-form-status.js';

  let {
    pit38,
    lossDeduction,
  }: {
    pit38: Pit38Fields;
    lossDeduction?: ApplyLossCarryForwardResult | undefined;
  } = $props();

  const perYear = $derived(lossDeduction?.perYear ?? []);
  const residual = (entry: LossDeductionEntry) =>
    Math.max(entry.totalLossPln - entry.previouslyDeductedPln, 0);
  /** Most that the 50% method would allow (art. 9 ust. 3 pkt 1 updof). */
  const halfCap = (entry: LossDeductionEntry) =>
    Math.min(entry.totalLossPln * LOSS_PER_YEAR_CAP, residual(entry));
  // The one-off limit is PLN 5m per loss year, so above PLN 10m half is more.
  const lowerOneOff = $derived(
    perYear.filter(
      (entry) =>
        entry.method === 'one-off' &&
        entry.capPln > 0 &&
        entry.capPln < halfCap(entry),
    ),
  );
  const expiredWarnings = $derived(
    (lossDeduction?.warnings ?? []).filter((w) => w.code === 'expired'),
  );
</script>

<div
  class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
>
  <SectionHeader
    title={m.tax_section_d()}
    seeTransactionsHref="/dashboard#trades"
    seeTransactionsLabel={m.taxform_see_trades()}
    docs={DOCS.pit38}
    sourceKeys={['art9', 'mfLosses']}
  />
  <div class="space-y-0.5">
    <FormField label={m.tax_d_prior_loss()} poz={30} value={pit38[30]} />

    {#if perYear.length > 0}
      <div class="py-2">
        <p
          class="mb-1.5 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          {m.tax_d_loss_breakdown_title()}
        </p>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead>
              <tr
                class="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"
              >
                <th class="px-2 py-1 font-medium">
                  {m.tax_d_loss_breakdown_year()}
                </th>
                <th class="px-2 py-1 font-medium">{m.lossmethod_label()}</th>
                <th class="px-2 py-1 text-right font-medium">
                  {m.tax_d_loss_breakdown_cap()}
                </th>
                <th class="px-2 py-1 text-right font-medium">
                  {m.tax_d_loss_breakdown_deducted()}
                </th>
                <th class="px-2 py-1 text-right font-medium">
                  {m.tax_d_loss_breakdown_residual()}
                </th>
              </tr>
            </thead>
            <tbody>
              {#each perYear as entry (entry.year)}
                <tr
                  class="border-b border-slate-100 last:border-b-0 dark:border-slate-800"
                >
                  <td
                    class="px-2 py-1 font-medium text-slate-900 dark:text-slate-100"
                  >
                    {entry.year}
                  </td>
                  <td class="px-2 py-1 text-slate-600 dark:text-slate-400">
                    {entry.method === 'one-off'
                      ? m.lossmethod_one_off()
                      : m.lossmethod_half()}
                  </td>
                  <td
                    class="px-2 py-1 text-right tabular-nums text-slate-600 dark:text-slate-400"
                  >
                    {formatPlnValue(entry.capPln)}
                  </td>
                  <td
                    class="px-2 py-1 text-right tabular-nums text-slate-900 dark:text-slate-100"
                  >
                    {formatPlnValue(entry.deductedPln)}
                  </td>
                  <td
                    class="px-2 py-1 text-right tabular-nums text-slate-600 dark:text-slate-400"
                  >
                    {formatPlnValue(
                      Math.max(residual(entry) - entry.deductedPln, 0),
                    )}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#each lowerOneOff as entry (entry.year)}
          <p class="mt-1.5 text-xs text-amber-800 dark:text-amber-200">
            {m.calc_loss_one_off_lower({
              year: entry.year,
              oneOff: formatPlnValue(entry.capPln),
              half: formatPlnValue(halfCap(entry)),
            })}
          </p>
        {/each}
      </div>
    {/if}

    {#each expiredWarnings as w (w.year)}
      <div
        class="my-1 flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/50 dark:bg-amber-500/10 dark:text-amber-200"
      >
        <AlertTriangle size={14} class="mt-0.5 shrink-0" />
        <span>
          {m.tax_d_loss_warning_expired({
            year: w.year,
            amount: formatPlnValue(w.amountPln),
          })}
        </span>
      </div>
    {/each}

    <FormField label={m.tax_d_tax_base()} poz={31} value={pit38[31]} />
    <FormField label={m.tax_d_tax_rate()} poz={32} value={19} suffix="%" />
    <FormField label={m.tax_d_tax_amount()} poz={33} value={pit38[33]} />
    <FormField label={m.tax_d_foreign_tax()} poz={34} value={pit38[34]} />
    <FormField
      label={m.tax_d_tax_due()}
      poz={35}
      value={pit38[35]}
      highlighted={true}
    />
  </div>
</div>
