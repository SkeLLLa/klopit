<script lang="ts">
  import { Info } from '@lucide/svelte';

  import type { PitZgFields } from '../../core/types.js';
  import FormField, { getFormYear } from './FormField.svelte';
  import SectionHeader from './SectionHeader.svelte';

  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { pickLegalSources } from '#lib/components/docs/sources.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { pitZgPosition } from '#lib/utils/pit38-edition.js';
  import { DOCS } from '#lib/utils/tax-form-status.js';

  let { pitZg }: { pitZg: PitZgFields } = $props();

  const formYear = getFormYear();
  const printed = (position: 6 | 7 | 29 | 30) =>
    pitZgPosition({ position, year: formYear() });
  const sources = pickLegalSources({ keys: ['art30b', 'mfBrochure2026'] });

  const hasCapitalGains = $derived(pitZg.proceedsPln !== undefined);
  const hasDividends = $derived(pitZg.dividendIncomePln !== undefined);
  const titleCountry = $derived(`${pitZg.country} - ${pitZg.countryNamePl}`);
</script>

<div class="space-y-4">
  <h2 class="text-lg font-semibold text-slate-900 dark:text-slate-100">
    {m.tax_pitzg_title({ country: titleCountry })}
  </h2>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
    <a
      href={localizeHref(DOCS.pitZg.path)}
      class="text-slate-600 underline underline-offset-2 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
    >
      {DOCS.pitZg.label()}
    </a>
    <GroundingLinks {sources} />
  </div>

  {#if !pitZg.required}
    {#if hasCapitalGains || !hasDividends}
      <p
        class="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
      >
        {m.tax_pitzg_not_required_notice()}
      </p>
    {/if}
    {#if hasDividends}
      <p
        class="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
      >
        {m.tax_pitzg_not_required_dividend_notice()}
      </p>
    {/if}
  {/if}
  <div
    class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
  >
    <div class="space-y-0.5">
      <FormField
        label={m.tax_pitzg_country_name()}
        printedPoz={printed(6)}
        value={pitZg.countryNamePl}
      />
      <FormField
        label={m.tax_pitzg_country_code()}
        printedPoz={printed(7)}
        value={pitZg.country}
      />
    </div>
  </div>

  {#if hasCapitalGains}
    <div
      class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
    >
      <div
        class="mb-3 flex items-center justify-between gap-3 border-b border-slate-200 pb-2 dark:border-slate-700"
      >
        <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-200">
          {m.tax_pitzg_section_c()}
        </h3>
        <div class="flex items-center gap-2">
          <span
            class="inline-flex items-center text-slate-400"
            title={m.tax_pitzg_section_c_tooltip()}
          >
            <Info size={14} />
          </span>
        </div>
      </div>
      <div class="space-y-0.5">
        <FormField
          label={m.tax_pitzg_income_item_29()}
          printedPoz={printed(29)}
          value={pitZg.gainPln ?? 0}
        />
        <FormField
          label={m.tax_pitzg_tax_item_30()}
          printedPoz={printed(30)}
          value={pitZg.tradeForeignTaxPln ?? 0}
          help={m.tax_pitzg_tax_item_30_help()}
        />
      </div>
    </div>
  {/if}

  {#if hasDividends}
    <div
      class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
    >
      <SectionHeader title={m.tax_pitzg_dividend_title()} />
      <div class="space-y-0.5">
        <FormField
          label={m.tax_pitzg_dividend_income()}
          value={pitZg.dividendIncomePln ?? 0}
        />
        <FormField
          label={m.tax_pitzg_foreign_tax()}
          value={pitZg.dividendForeignTaxPln ?? 0}
        />
        <FormField
          label={m.tax_pitzg_deductible_tax()}
          value={pitZg.deductibleDividendTaxPln ?? 0}
        />
      </div>
    </div>
  {/if}
</div>
