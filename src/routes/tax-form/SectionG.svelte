<script lang="ts">
  import type { Pit38Fields } from '../../core/types.js';
  import FormField from './FormField.svelte';
  import SectionHeader from './SectionHeader.svelte';

  import { m } from '#lib/paraglide/messages.js';
  import { DOCS } from '#lib/utils/tax-form-status.js';

  let {
    pit38,
    dividendAddBackPln = 0,
    mergerIncomePln = 0,
    domesticMergerIncomePln = 0,
  }: {
    pit38: Pit38Fields;
    dividendAddBackPln?: number;
    /** All merger income, from Poland and abroad. */
    mergerIncomePln?: number;
    /** Its part from Poland, taxed in poz. 46 and not 47. */
    domesticMergerIncomePln?: number;
  } = $props();
</script>

{#snippet mergerIncome(amountPln: number)}
  {#if amountPln > 0}
    <FormField
      label={m.tax_g_merger_income_label()}
      value={amountPln}
      help={m.tax_g_merger_income_help()}
    />
  {/if}
{/snippet}

<div
  class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
>
  <SectionHeader
    title={m.tax_section_g()}
    seeTransactionsHref="/dashboard#dividends"
    seeTransactionsLabel={m.taxform_see_dividends()}
    docs={DOCS.dividends}
    sourceKeys={['art30a', 'art45']}
  />
  <div class="space-y-0.5">
    <FormField label={m.tax_g_flat_rate_tax()} poz={46} value={pit38[46]} />
    {@render mergerIncome(domesticMergerIncomePln)}
    <FormField label={m.tax_g_dividend_tax()} poz={47} value={pit38[47]} />
    {@render mergerIncome(mergerIncomePln - domesticMergerIncomePln)}
    <FormField
      label={m.tax_g_foreign_withholding()}
      poz={48}
      value={pit38[48]}
    />
    {#if dividendAddBackPln > 0}
      <FormField
        label={m.tax_g_wht_add_back_label()}
        value={dividendAddBackPln}
        help={m.tax_g_wht_add_back_help()}
      />
    {/if}
    <FormField label={m.tax_g_difference()} poz={49} value={pit38[49]} />
    <FormField label={m.tax_g_advance_payments()} poz={50} value={pit38[50]} />
    <div class="my-2 border-t border-slate-200 dark:border-slate-600"></div>
    <FormField
      label={m.tax_g_tax_to_pay()}
      poz={51}
      value={pit38[51]}
      highlighted={pit38[51] > 0}
    />
    <FormField
      label={m.tax_g_overpayment()}
      poz={52}
      value={pit38[52]}
      highlighted={pit38[52] > 0}
    />
  </div>
</div>
