<script lang="ts">
  import { ArrowRight } from '@lucide/svelte';

  import { docsSources } from '#lib/components/docs/grounding.js';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import LegalClaim from '#lib/components/docs/LegalClaim.svelte';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';

  pageTitle.set(m.page_pitzg_h1());

  const sources = docsSources({
    keys: [
      'pitzgForm',
      'art30b',
      'mfBrochure2026',
      'art30a',
      'oecdModel',
      'mfPit38Guide',
    ],
  });
</script>

{#snippet citations(keys: string[])}
  <GroundingLinks {sources} {keys} />
{/snippet}

<article class="space-y-8">
  <header class="space-y-3">
    <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_h1()}
    </h1>
    <LegalClaim
      body={m.page_pitzg_intro()}
      {sources}
      keys={['art30b', 'mfBrochure2026']}
    />
  </header>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_sec1_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.page_pitzg_sec1_body()}
      {@render citations(['pitzgForm', 'mfBrochure2026'])}
    </p>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_sec2_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.page_pitzg_sec2_body()}
      {@render citations(['art30b', 'mfPit38Guide'])}
    </p>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_sec3_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.page_pitzg_sec3_body()}
      {@render citations(['art30a'])}
    </p>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_sec4_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.page_pitzg_sec4_body()}
      {@render citations(['oecdModel'])}
    </p>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_sec5_title()}
    </h2>
    <ul
      class="list-disc space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
    >
      <li>{m.page_pitzg_sec5_b1()}{@render citations(['oecdModel'])}</li>
      <li>{m.page_pitzg_sec5_b2()}{@render citations(['oecdModel'])}</li>
      <li>{m.page_pitzg_sec5_b3()}{@render citations(['oecdModel'])}</li>
      <li>{m.page_pitzg_sec5_b4()}</li>
    </ul>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_sec6_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.page_pitzg_sec6_body()}
      {@render citations(['art30b', 'oecdModel'])}
    </p>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_pitzg_reading()}
      {@render citations(['mfBrochure2026'])}
    </p>
  </section>

  <section
    class="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-500/25 dark:bg-emerald-500/10"
  >
    <h2 class="text-xl font-semibold text-emerald-900 dark:text-emerald-200">
      {m.page_pitzg_sec7_title()}
    </h2>
    <p
      class="text-sm leading-relaxed text-emerald-900/80 dark:text-emerald-200/80"
    >
      {m.page_pitzg_sec7_body()}
    </p>
    <a
      href={localizeHref('/settings')}
      class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-600"
    >
      {m.page_pitzg_sec7_cta()}
      <ArrowRight size={12} />
    </a>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pitzg_sec8_title()}
    </h2>
    <GroundingLinks {sources} variant="list" />
  </section>
</article>
