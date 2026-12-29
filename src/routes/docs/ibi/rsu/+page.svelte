<script lang="ts">
  import { docsSources } from '#lib/components/docs/grounding.js';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { m } from '#lib/paraglide/messages.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { pageHref } from '#lib/utils/page-href.js';

  pageTitle.set(m.page_docs_ibi_rsu());

  const sources = docsSources({ keys: ['art24', 'art22', 'kis718771'] });
</script>

<div class="space-y-6">
  <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
    {m.page_docs_ibi_rsu()}
  </h1>

  <p class="leading-relaxed text-slate-700 dark:text-slate-300">
    {m.docs_ibi_rsu_intro()}
  </p>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ibi_rsu_export_title()}
    </h2>
    <ol class="list-decimal space-y-2 pl-6 text-slate-700 dark:text-slate-300">
      <li>{@html m.docs_ibi_rsu_step1()}</li>
      <li>{@html m.docs_ibi_rsu_step2()}</li>
      <li>{@html m.docs_ibi_rsu_step3()}</li>
      <li>{@html m.docs_ibi_rsu_step4()}</li>
    </ol>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_ib_tips_title()}
    </h2>
    <ul class="list-disc space-y-2 pl-6 text-slate-700 dark:text-slate-300">
      <li>
        {@html m.docs_ibi_rsu_tip1()}
        <GroundingLinks {sources} />
      </li>
      <li>{@html m.docs_ibi_rsu_tip2()}</li>
    </ul>
  </section>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-800 dark:text-slate-200">
      {m.docs_related_title()}
    </h2>
    <p>
      <a
        href={pageHref('/docs/rsu-espp')}
        class="font-semibold text-emerald-600 underline-offset-2 hover:underline dark:text-emerald-400"
      >
        {m.nav_docs_rsu_espp()}
      </a>
    </p>
  </section>
</div>
