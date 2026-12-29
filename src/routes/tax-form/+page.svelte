<script lang="ts">
  import {
    RefreshCw,
    AlertCircle,
    ArrowRight,
    AlertTriangle,
    Info,
  } from '@lucide/svelte';

  import CalculationNotes from '#lib/components/CalculationNotes.svelte';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { pickLegalSources } from '#lib/components/docs/sources.js';
  import { db } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { isStoredResultStale } from '#lib/services/session.js';
  import { calculateSessionTaxes } from '#lib/services/tax.js';
  import { createLogger } from '#lib/state/logger.svelte.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { useLiveQuery } from '#lib/utils/live-query.svelte.js';
  import { pit38Edition } from '#lib/utils/pit38-edition.js';
  import {
    copyBlockReason,
    describeCalculationError,
    DOCS,
    exceedsSolidarityLevyThreshold,
    hasIncompleteCounts,
    isTaxFormIncomplete,
  } from '#lib/utils/tax-form-status.js';
  import { useSessionBootstrap } from '#lib/utils/use-session-bootstrap.svelte.js';

  const log = createLogger('tax-form');
  import { oppTaxDueBase } from '../../core/tax/opp.js';
  import { requiredPitZg } from '../../core/tax/pit-zg.js';
  import DocumentSidebar from './DocumentSidebar.svelte';
  import { setCopyBlock, setFormYear } from './FormField.svelte';
  import OppDonation from './OppDonation.svelte';
  import PitZgView from './PitZgView.svelte';
  import SectionA from './SectionA.svelte';
  import SectionC from './SectionC.svelte';
  import SectionD from './SectionD.svelte';
  import SectionE from './SectionE.svelte';
  import SectionF from './SectionF.svelte';
  import SectionG from './SectionG.svelte';
  import SectionH from './SectionH.svelte';

  pageTitle.set(m.page_tax_form());

  // --- Bootstrap session state (in case user navigates here directly) ---
  const bootstrap = useSessionBootstrap();

  // --- State ---
  let calculating = $state(false);
  let error: string | null = $state(null);

  const session = $derived(bootstrap.activeSession);
  const sessionId = $derived(bootstrap.activeSessionId);

  // Read tax summary from Dexie
  const taxSummaryQuery = useLiveQuery(
    async () => (sessionId ? db.taxSummaries.get(sessionId) : undefined),
    { deps: () => sessionId },
  );
  const taxSummary = $derived(taxSummaryQuery.current);
  const pit38 = $derived(taxSummary?.pit38);
  // Absent on summaries saved before the field existed: show nothing until
  // the next (re)calculation fills it in.
  const missingRateCount = $derived(taxSummary?.missingRateCount ?? 0);
  // Sells of carry-ins whose acquisition cost is unknown (counted as 0).
  const missingCostCount = $derived(taxSummary?.missingCostCount ?? 0);
  // Carry-in snapshots that contradict the imported history (skipped, so the
  // holdings may include shares that no longer exist).
  const inconsistentCarryInCount = $derived(
    taxSummary?.inconsistentCarryInCount ?? 0,
  );
  // Rows without an account of an instrument also held in an assigned account.
  const unassignedOverlapCount = $derived(
    taxSummary?.unassignedOverlapCount ?? 0,
  );
  // Buy trades closing a short whose opening short sale is not in this session.
  const unmatchedShortCoverCount = $derived(
    taxSummary?.unmatchedShortCoverCount ?? 0,
  );
  // Shorts open when their instrument merged; their result is not calculated.
  const mergedShortCount = $derived(taxSummary?.mergedShortCount ?? 0);
  const incomplete = $derived(isTaxFormIncomplete(taxSummary));
  const hasCounts = $derived(hasIncompleteCounts(taxSummary));
  const staleQuery = useLiveQuery(
    () => (sessionId ? isStoredResultStale({ sessionId }) : undefined),
    { deps: () => sessionId },
  );
  const stale = $derived(staleQuery.current === true);
  // Stale or incomplete results must not be filed: disable copying PIT-38 values.
  setCopyBlock(() =>
    // Not known yet counts as stale.
    copyBlockReason({ stale: staleQuery.current !== false, incomplete }),
  );

  const formYear = $derived(session?.year ?? new Date().getFullYear());
  setFormYear(() => formYear);
  const edition = $derived(pit38Edition({ year: formYear }));
  const levyApplies = $derived(
    pit38 !== undefined &&
      exceedsSolidarityLevyThreshold({ pit38, year: formYear }),
  );
  const levySources = pickLegalSources({ keys: ['art30h', 'kis702679'] });

  type ActiveDocument = 'pit38' | { pitZg: string };
  let activeDocument: ActiveDocument = $state('pit38');

  const pitZgList = $derived(taxSummary?.pitZg ?? []);
  const pitZgCountries = $derived(
    requiredPitZg(pitZgList).map((z) => z.country),
  );
  const pitZgInformationalCountries = $derived(
    pitZgList.filter((z) => !z.required).map((z) => z.country),
  );
  const pitZgMap = $derived(new Map(pitZgList.map((z) => [z.country, z])));
  const activePitZg = $derived.by(() => {
    const doc = activeDocument;
    if (typeof doc === 'object') {
      return pitZgMap.get(doc.pitZg);
    }
    return undefined;
  });

  // Every table that can produce income on its own: a refund of withholding tax
  // is added back (art. 45 ust. 3a updof) and a merger can pay cash.
  const incomeRowCount = useLiveQuery(
    async () => {
      if (!sessionId) return 0;
      const counts = await Promise.all(
        [
          db.trades,
          db.dividends,
          db.creditInterests,
          db.withholdingTaxes,
          db.corporateActions,
        ].map((table) => table.where('sessionId').equals(sessionId).count()),
      );
      return counts.reduce((sum, count) => sum + count, 0);
    },
    { deps: () => sessionId },
  );
  const countsLoaded = $derived(incomeRowCount.current !== undefined);
  const hasData = $derived((incomeRowCount.current ?? 0) > 0);

  // Track sessionId we've already failed for, so a thrown error doesn't
  // re-arm the auto-calc effect into an infinite loop.
  let failedSessionId: string | null = $state(null);

  // Auto-calculate on navigation when session has data but no results.
  // Depend only on `sessionId` (not the full session record) so writes to
  // the session row during calculation don't re-trigger the effect.
  $effect(() => {
    if (
      sessionId &&
      countsLoaded &&
      hasData &&
      !pit38 &&
      !calculating &&
      failedSessionId !== sessionId
    ) {
      log.info('auto-calc trigger', { sessionId });
      void runCalculation();
    }
  });

  async function runCalculation() {
    if (!sessionId) return;
    calculating = true;
    error = null;
    failedSessionId = null;
    try {
      await calculateSessionTaxes({ sessionId });
    } catch (e) {
      log.error('runCalculation failed', e);
      error = describeCalculationError(e);
      failedSessionId = sessionId;
    } finally {
      calculating = false;
    }
  }
</script>

<h1 class="sr-only">{m.page_tax_form()}</h1>

{#if !session}
  <!-- No session selected -->
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <AlertCircle size={40} class="mb-3 text-slate-400" />
    <p class="text-sm text-slate-500 dark:text-slate-400">
      {m.tax_error_no_session()}
    </p>
    <a
      href={localizeHref('/data')}
      class="mt-3 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
    >
      {m.tax_go_to_data()} <ArrowRight size={14} />
    </a>
    <a
      href={localizeHref('/docs/pit-38')}
      class="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
    >
      {m.nav_docs_pit38()} <ArrowRight size={12} />
    </a>
  </div>
{:else if !countsLoaded && !pit38}
  <!-- Counts not loaded yet — show neutral spinner instead of "no data" -->
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <RefreshCw size={32} class="mb-3 animate-spin text-slate-400" />
  </div>
{:else if !hasData && !pit38}
  <!-- Session has no data -->
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <AlertCircle size={40} class="mb-3 text-slate-400" />
    <p class="text-sm text-slate-500 dark:text-slate-400">
      {m.tax_error_no_data()}
    </p>
    <a
      href={localizeHref('/data')}
      class="mt-3 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
    >
      {m.tax_go_to_data()} <ArrowRight size={14} />
    </a>
  </div>
{:else if calculating}
  <!-- Calculating -->
  <div
    role="status"
    class="flex flex-col items-center justify-center py-24 text-center"
  >
    <RefreshCw size={32} class="mb-3 animate-spin text-blue-500" />
    <p class="text-sm text-slate-600 dark:text-slate-400">
      {m.tax_calculating()}
    </p>
  </div>
{:else if error}
  <!-- Error -->
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <AlertCircle size={40} class="mb-3 text-red-500" />
    <p class="text-sm text-red-600 dark:text-red-400">
      {error}
    </p>
    <button
      onclick={() => void runCalculation()}
      class="mt-3 rounded bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
    >
      {m.tax_retry()}
    </button>
  </div>
{:else if pit38}
  <!-- Tax form with sidebar -->
  <div class="space-y-4">
    <!-- Header with recalculate -->
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold text-slate-900 dark:text-slate-100">
        PIT-38 ({session.year})
        {#if edition !== undefined}
          <span
            class="block text-xs font-normal text-slate-500 dark:text-slate-400"
          >
            {m.calc_edition({ edition })}
          </span>
        {/if}
      </h2>
      <button
        type="button"
        onclick={() => void runCalculation()}
        class={[
          'inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium',
          stale
            ? 'bg-amber-600 text-white hover:bg-amber-700'
            : incomplete
              ? 'bg-red-600 text-white hover:bg-red-700'
              : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800',
        ]}
      >
        <RefreshCw size={14} aria-hidden="true" />
        {m.tax_recalculate()}
      </button>
    </div>

    {#if edition === undefined}
      <p
        class="flex items-start gap-2 rounded border border-amber-400 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-500/60 dark:bg-amber-500/10 dark:text-amber-200"
      >
        <AlertTriangle size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{m.calc_edition_worksheet({ year: session.year })}</span>
      </p>
    {/if}

    <!-- Stale banner -->
    {#if stale}
      <div
        role="alert"
        class="flex items-center gap-3 rounded border border-amber-400 bg-amber-50 px-4 py-2 dark:border-amber-500/60 dark:bg-amber-500/10"
      >
        <div
          class="flex items-center gap-2 text-sm text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle size={16} class="shrink-0" aria-hidden="true" />
          <span>{m.tax_form_stale_banner()}</span>
        </div>
      </div>
    {/if}

    <!-- Incomplete results banner (non-dismissable) -->
    {#if hasCounts}
      <div
        role="alert"
        class="flex items-start justify-between gap-3 rounded border border-red-400 bg-red-50 px-4 py-3 dark:border-red-500/60 dark:bg-red-500/10"
      >
        <div
          class="flex items-start gap-2 text-sm text-red-800 dark:text-red-200"
        >
          <AlertCircle size={16} class="mt-0.5 shrink-0" />
          <div class="space-y-2">
            <p class="font-semibold">{m.tax_form_results_incomplete()}</p>
            {#if missingRateCount > 0}
              <div>
                <p class="font-medium">{m.tax_form_missing_rates_title()}</p>
                <p>
                  {m.tax_form_missing_rates_body({ count: missingRateCount })}
                </p>
                <a
                  href={localizeHref('/dashboard#trades')}
                  class="mt-1 inline-block text-xs font-medium text-red-700 hover:underline dark:text-red-300"
                >
                  {m.taxform_see_trades()}
                </a>
              </div>
            {/if}
            {#if missingCostCount > 0}
              <div>
                <p class="font-medium">{m.tax_form_missing_cost_title()}</p>
                <p>
                  {m.tax_form_missing_cost_body({ count: missingCostCount })}
                </p>
                <a
                  href={localizeHref('/data#carry-in')}
                  class="mt-1 inline-block text-xs font-medium text-red-700 hover:underline dark:text-red-300"
                >
                  {m.data_tab_carry_in()}
                </a>
              </div>
            {/if}
            {#if inconsistentCarryInCount > 0}
              <div>
                <p class="font-medium">
                  {m.tax_form_inconsistent_carry_in_title()}
                </p>
                <p>
                  {m.tax_form_inconsistent_carry_in_body({
                    count: inconsistentCarryInCount,
                  })}
                </p>
                <a
                  href={localizeHref('/data#carry-in')}
                  class="mt-1 inline-block text-xs font-medium text-red-700 hover:underline dark:text-red-300"
                >
                  {m.data_tab_carry_in()}
                </a>
              </div>
            {/if}
            {#if unassignedOverlapCount > 0}
              <div>
                <p class="font-medium">
                  {m.tax_form_unassigned_overlap_title()}
                </p>
                <p>
                  {m.tax_form_unassigned_overlap_body({
                    count: unassignedOverlapCount,
                  })}
                </p>
                <a
                  href={localizeHref('/data')}
                  class="mt-1 inline-block text-xs font-medium text-red-700 hover:underline dark:text-red-300"
                >
                  {m.nav_data()}
                </a>
              </div>
            {/if}
            {#if unmatchedShortCoverCount > 0}
              <div>
                <p class="font-medium">
                  {m.tax_form_unmatched_short_cover_title()}
                </p>
                <p>
                  {m.tax_form_unmatched_short_cover_body({
                    count: unmatchedShortCoverCount,
                  })}
                </p>
                <a
                  href={localizeHref('/data')}
                  class="mt-1 inline-block text-xs font-medium text-red-700 hover:underline dark:text-red-300"
                >
                  {m.nav_data()}
                </a>
              </div>
            {/if}
            {#if mergedShortCount > 0}
              <div>
                <p class="font-medium">{m.tax_form_merged_short_title()}</p>
                <p>
                  {m.tax_form_merged_short_body({ count: mergedShortCount })}
                </p>
                <a
                  href={localizeHref('/data')}
                  class="mt-1 inline-block text-xs font-medium text-red-700 hover:underline dark:text-red-300"
                >
                  {m.nav_data()}
                </a>
              </div>
            {/if}
          </div>
        </div>
      </div>
    {/if}

    {#if taxSummary}
      <CalculationNotes
        {session}
        summary={taxSummary}
        onrecalculate={runCalculation}
      />
    {/if}

    {#if levyApplies}
      <section
        aria-labelledby="levy-title"
        class="space-y-1.5 rounded border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/10 dark:text-amber-100"
      >
        <h3 id="levy-title" class="flex items-center gap-2 font-semibold">
          <AlertTriangle size={16} class="shrink-0" aria-hidden="true" />
          {m.calc_levy_title()}
        </h3>
        <p>{m.calc_levy_body()}</p>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <a
            href={`${localizeHref(DOCS.pit38.path)}#danina`}
            class="underline underline-offset-2"
          >
            {DOCS.pit38.label()}
          </a>
          <GroundingLinks sources={levySources} />
        </div>
      </section>
    {/if}

    <!-- Transparency banner -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded border border-blue-200 bg-blue-50 px-4 py-2 text-sm dark:border-blue-500/40 dark:bg-blue-500/10"
    >
      <div class="flex items-center gap-2 text-blue-800 dark:text-blue-200">
        <Info size={16} class="shrink-0" />
        <span>{m.taxform_transparency_banner_body()}</span>
      </div>
      <a
        href={localizeHref('/dashboard')}
        class="shrink-0 text-xs font-medium text-blue-700 hover:underline dark:text-blue-300"
      >
        {m.taxform_transparency_banner_cta()}
        <ArrowRight size={12} class="inline" />
      </a>
    </div>

    {#if incomplete}
      <p
        class="w-fit rounded border-2 border-dashed border-red-500 px-3 py-1 text-sm font-bold tracking-wider text-red-600 uppercase dark:text-red-400"
      >
        {m.tax_form_missing_rates_draft()}
      </p>
    {/if}

    <!-- Sidebar + Content layout -->
    <div class="flex flex-col gap-6 lg:flex-row">
      <DocumentSidebar
        countries={pitZgCountries}
        informationalCountries={pitZgInformationalCountries}
        {activeDocument}
        onselect={(doc) => (activeDocument = doc)}
      />

      <div class={['min-w-0 flex-1', (incomplete || stale) && 'opacity-60']}>
        {#if typeof activeDocument === 'string'}
          <!-- PIT-38 sections -->
          <div class="space-y-4">
            <SectionA />
            <SectionC {pit38} />
            <SectionD {pit38} lossDeduction={taxSummary?.lossDeduction} />
            <SectionE {pit38} />
            <SectionF {pit38} />
            <SectionG
              {pit38}
              dividendAddBackPln={taxSummary?.totalDividendAddBackPln ?? 0}
              mergerIncomePln={taxSummary?.totalMergerIncomePln ?? 0}
              domesticMergerIncomePln={taxSummary?.domesticMergerIncomePln ?? 0}
            />
            <SectionH {pit38} />
            <OppDonation
              sessionId={session.id}
              taxDueBase={oppTaxDueBase({ pit38 })}
              krs={session.oppKrs ?? ''}
              details={session.oppDetails ?? ''}
              consent={session.oppConsent ?? false}
            />
          </div>
        {:else if activePitZg}
          <PitZgView pitZg={activePitZg} />
        {/if}
      </div>
    </div>
  </div>
{:else}
  <!--
    Fallback: data exists, no error, not calculating, but pit38 not yet
    populated. Likely a transient gap between Dexie write and liveQuery
    fire — surface a manual retry instead of leaving the page blank.
  -->
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <AlertCircle size={40} class="mb-3 text-slate-400" />
    <p class="text-sm text-slate-500 dark:text-slate-400">
      {m.tax_calculating()}
    </p>
    <button
      onclick={() => void runCalculation()}
      class="mt-3 rounded bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
    >
      {m.tax_retry()}
    </button>
  </div>
{/if}
