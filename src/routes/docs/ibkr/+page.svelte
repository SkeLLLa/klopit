<script lang="ts">
  import { ArrowRight } from '@lucide/svelte';

  import { docsSources } from '#lib/components/docs/grounding.js';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import LegalClaim from '#lib/components/docs/LegalClaim.svelte';
  import { m } from '#lib/paraglide/messages.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { pageHref } from '#lib/utils/page-href.js';

  pageTitle.set(m.page_docs_ib());

  const sources = docsSources({
    keys: [
      'ibkrFees',
      'art30a',
      'art24',
      'art22',
      'kis718309',
      'kis706572',
      'kis721570',
      'kis496960',
      'du2026-1585',
    ],
  });
</script>

{#snippet citations(keys: string[])}
  <GroundingLinks {sources} {keys} />
{/snippet}

<div class="space-y-6">
  <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
    {m.page_docs_ib()}
  </h1>

  <p class="leading-relaxed text-slate-700 dark:text-slate-300">
    {m.docs_ib_intro()}
  </p>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ib_export_title()}
    </h2>
    <ol class="list-decimal space-y-2 pl-6 text-slate-700 dark:text-slate-300">
      <li>{@html m.docs_ib_step1()}</li>
      <li>{@html m.docs_ib_step2()}</li>
      <li>{@html m.docs_ib_step3()}</li>
      <li>{@html m.docs_ib_step4()}</li>
      <li>{@html m.docs_ib_step5()}</li>
    </ol>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ib_tips_title()}
    </h2>
    <ul class="list-disc space-y-2 pl-6 text-slate-700 dark:text-slate-300">
      <li>{m.docs_ib_tip1()}</li>
      <li>{m.docs_ib_tip2()}</li>
      <li>
        {m.docs_legal_ib_december()}
        <a
          href={`${pageHref('/docs/trade-vs-settlement-date')}#year-end`}
          class="font-semibold text-emerald-600 underline-offset-2 hover:underline dark:text-emerald-400"
        >
          {m.nav_docs_trade_settlement()}
        </a>
      </li>
    </ul>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ib_adr_title()}
    </h2>
    <LegalClaim
      body={m.docs_ib_adr_body()}
      {sources}
      keys={['ibkrFees', 'art30a']}
    />
  </section>

  <!-- Import warnings and the PIT-38 guide link here; keep the ids stable. -->
  <section id="events" class="space-y-6 scroll-mt-20">
    <div class="space-y-3">
      <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_events_title()}
      </h2>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_events_intro()}
      </p>
    </div>

    <section id="mergers" class="space-y-3 scroll-mt-20">
      <h3 class="text-lg font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_merger_title()}
      </h3>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_merger_body()}
      </p>
      <ul class="list-disc space-y-2 pl-6 text-slate-700 dark:text-slate-300">
        <li>
          {m.docs_legal_merger_neutral()}{@render citations([
            'art24',
            'kis718309',
          ])}
        </li>
        <li>
          {m.docs_legal_merger_taxable()}{@render citations(['art24', 'art22'])}
        </li>
      </ul>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_merger_reading()}
      </p>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_merger_manual()}
      </p>
    </section>

    <section id="spin-offs" class="space-y-3 scroll-mt-20">
      <h3 class="text-lg font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_spinoff_title()}
      </h3>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_spinoff_body()}
        {@render citations(['kis706572'])}
      </p>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_spinoff_manual()}
        {@render citations(['art22'])}
      </p>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_spinoff_reading()}
      </p>
    </section>

    <section id="rights" class="space-y-3 scroll-mt-20">
      <h3 class="text-lg font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_rights_title()}
      </h3>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_rights_body()}
      </p>
    </section>

    <section id="return-of-capital" class="space-y-3 scroll-mt-20">
      <h3 class="text-lg font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_roc_title()}
      </h3>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_roc_body()}
        {@render citations(['art30a'])}
      </p>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_roc_future()}
        {@render citations(['du2026-1585'])}
      </p>
    </section>

    <section id="securities-lending" class="space-y-3 scroll-mt-20">
      <h3 class="text-lg font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_lending_title()}
      </h3>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_lending_body()}
      </p>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_lending_pil()}
      </p>
    </section>

    <section id="short-sales" class="space-y-3 scroll-mt-20">
      <h3 class="text-lg font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_shorts_title()}
      </h3>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_shorts_body()}
        {@render citations(['art24'])}
      </p>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_shorts_fees()}
        {@render citations(['kis496960'])}
      </p>
    </section>

    <section id="currency-exchange" class="space-y-3 scroll-mt-20">
      <h3 class="text-lg font-semibold text-slate-800 dark:text-slate-200">
        {m.docs_legal_fx_title()}
      </h3>
      <p class="leading-relaxed text-slate-700 dark:text-slate-300">
        {m.docs_legal_fx_body()}
        {@render citations(['kis721570'])}
      </p>
    </section>
  </section>

  <GroundingLinks {sources} variant="list" />

  <a
    href={pageHref('/docs/ibkr/w8ben')}
    class="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 transition hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-500/10 dark:hover:bg-blue-500/20"
  >
    <div>
      <div class="text-sm font-semibold text-blue-900 dark:text-blue-100">
        {m.nav_docs_ibkr_w8ben()}
      </div>
      <div class="text-xs text-blue-800/80 dark:text-blue-200/80">
        {m.page_docs_ibkr_w8ben()}
      </div>
    </div>
    <ArrowRight size={16} class="text-blue-600 dark:text-blue-400" />
  </a>

  <p
    class="border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400"
  >
    {@html m.docs_more_brokers_coming()}
  </p>
</div>
