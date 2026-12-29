<script lang="ts">
  import type { Pit38Fields } from '../../core/types.js';
  import FormField, { getFormYear } from './FormField.svelte';
  import SectionHeader from './SectionHeader.svelte';

  import { m } from '#lib/paraglide/messages.js';
  import { pit38Position } from '#lib/utils/pit38-edition.js';
  import { DOCS } from '#lib/utils/tax-form-status.js';

  let { pit38 }: { pit38: Pit38Fields } = $props();

  // Forms before PIT-38(18) have no row for income exempt under art. 21 ust. 1
  // pkt 105a.
  const formYear = getFormYear();
  const hasExemptRow = $derived(
    pit38Position({ position: 24, year: formYear() }) !== undefined,
  );
</script>

<div
  class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
>
  <SectionHeader
    title={m.tax_section_c()}
    seeTransactionsHref="/dashboard#trades"
    seeTransactionsLabel={m.taxform_see_trades()}
    docs={DOCS.pit38}
    sourceKeys={['art30b']}
  />
  <div class="space-y-0.5">
    <FormField label={m.tax_c_pit8c_proceeds()} poz={20} value={pit38[20]} />
    <FormField label={m.tax_c_pit8c_costs()} poz={21} value={pit38[21]} />
    <div class="my-2 border-t border-slate-100 dark:border-slate-700"></div>
    <FormField label={m.tax_c_other_proceeds()} poz={22} value={pit38[22]} />
    <FormField label={m.tax_c_other_costs()} poz={23} value={pit38[23]} />
    <div class="my-2 border-t border-slate-100 dark:border-slate-700"></div>
    {#if hasExemptRow}
      <FormField label={m.tax_c_exempt_proceeds()} poz={24} value={pit38[24]} />
      <FormField label={m.tax_c_exempt_costs()} poz={25} value={pit38[25]} />
      <div class="my-2 border-t border-slate-100 dark:border-slate-700"></div>
    {/if}
    <FormField label={m.tax_c_total_proceeds()} poz={26} value={pit38[26]} />
    <FormField label={m.tax_c_total_costs()} poz={27} value={pit38[27]} />
    <FormField
      label={m.tax_c_gain()}
      poz={28}
      value={pit38[28]}
      highlighted={pit38[28] > 0}
    />
    <FormField
      label={m.tax_c_loss()}
      poz={29}
      value={pit38[29]}
      highlighted={pit38[29] > 0}
    />
  </div>
</div>
