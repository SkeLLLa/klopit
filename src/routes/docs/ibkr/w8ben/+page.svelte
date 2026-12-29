<script lang="ts">
  import { docsSources } from '#lib/components/docs/grounding.js';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import LegalClaim from '#lib/components/docs/LegalClaim.svelte';
  import { m } from '#lib/paraglide/messages.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';

  pageTitle.set(m.page_docs_ibkr_w8ben());

  const sources = docsSources({
    keys: [
      'irsW8ben',
      'irsInstructions',
      'irsTreaty',
      'kis709525',
      'nsa1171-22',
    ],
  });
</script>

{#snippet citations(keys: string[])}
  <GroundingLinks {sources} {keys} />
{/snippet}

<div class="space-y-6">
  <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
    {m.page_docs_ibkr_w8ben()}
  </h1>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ibkr_w8ben_intro_title()}
    </h2>
    <LegalClaim
      body={m.docs_ibkr_w8ben_intro_body()}
      {sources}
      keys={['irsW8ben', 'irsTreaty']}
    />
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ibkr_w8ben_why_title()}
    </h2>
    <p class="text-slate-700 dark:text-slate-300">
      {@html m.docs_ibkr_w8ben_why_body()}
      {@render citations(['kis709525', 'nsa1171-22'])}
    </p>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ibkr_w8ben_detect_title()}
    </h2>
    <p class="text-slate-700 dark:text-slate-300">
      {m.docs_ibkr_w8ben_detect_body()}
      {@render citations(['irsInstructions'])}
    </p>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ibkr_w8ben_where_title()}
    </h2>
    <p class="text-slate-700 dark:text-slate-300">
      {@html m.docs_ibkr_w8ben_where_body()}
    </p>
    <p
      class="rounded border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/60 dark:bg-amber-500/10 dark:text-amber-200"
    >
      {m.docs_ibkr_w8ben_renewal_note()}
      {@render citations(['irsInstructions'])}
    </p>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ibkr_w8ben_links_title()}
    </h2>
    <GroundingLinks {sources} variant="list" />
  </section>
</div>
