<script lang="ts">
  import { AlertCircle, ArrowRight, Info } from '@lucide/svelte';

  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { pickLegalSources } from '#lib/components/docs/sources.js';
  import PriorLossTable from '#lib/components/PriorLossTable.svelte';
  import { m } from '#lib/paraglide/messages.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { pageHref } from '#lib/utils/page-href.js';
  import { useSessionBootstrap } from '#lib/utils/use-session-bootstrap.svelte.js';

  pageTitle.set(m.page_prior_losses());

  const sources = pickLegalSources({ keys: ['art9', 'mfLosses'] });

  // Bootstrap session state if user lands here directly.
  const bootstrap = useSessionBootstrap();

  const session = $derived(bootstrap.activeSession);
</script>

<div class="space-y-4">
  <div>
    <h1 class="text-lg font-semibold text-slate-900 dark:text-slate-100">
      {m.prior_losses_title()}
    </h1>
    {#if session}
      <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {m.prior_losses_intro({ year: session.year })}
      </p>
    {/if}
  </div>

  <div
    class="flex items-start gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-500/40 dark:bg-blue-500/10 dark:text-blue-200"
  >
    <Info size={14} class="mt-0.5 shrink-0" />
    <div class="space-y-1">
      <p>{m.prior_losses_cap_explainer()}</p>
      <p>{m.lossmethod_explain_half()}</p>
      <p>{m.lossmethod_explain_one_off()}</p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a
          href={`${pageHref('/docs/pit-38')}#straty`}
          class="underline underline-offset-2"
        >
          {m.nav_docs_pit38()}
        </a>
        <a
          href={pageHref('/docs/prior-year-losses')}
          class="underline underline-offset-2"
        >
          {m.nav_docs_loss_deduction()}
        </a>
        <GroundingLinks {sources} />
      </div>
    </div>
  </div>

  {#if !session}
    <div
      class="flex flex-col items-center justify-center rounded border border-dashed border-slate-300 py-12 text-center dark:border-slate-700"
    >
      <AlertCircle size={32} class="mb-2 text-slate-400" />
      <p class="text-sm text-slate-500 dark:text-slate-400">
        {m.prior_losses_no_session()}
      </p>
      <a
        href={pageHref('/data')}
        class="mt-3 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
      >
        {m.tax_go_to_data()} <ArrowRight size={14} />
      </a>
    </div>
  {:else}
    <div
      class="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800"
    >
      <PriorLossTable sessionId={session.id} sessionYear={session.year} />
    </div>
  {/if}
</div>
