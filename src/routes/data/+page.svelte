<script lang="ts">
  import type { ImportWarning } from '../../core/types.js';
  import ActionBar from './ActionBar.svelte';
  import CarryInTable from './CarryInTable.svelte';
  import CorporateActionsTable from './CorporateActionsTable.svelte';
  import CountryMappingTable from './CountryMappingTable.svelte';
  import CreditInterestTable from './CreditInterestTable.svelte';
  import DataTabs, { type TabId } from './DataTabs.svelte';
  import DividendsTable from './DividendsTable.svelte';
  import EmptyState from './EmptyState.svelte';
  import OtherCostsTable from './OtherCostsTable.svelte';
  import SessionBar from './SessionBar.svelte';
  import SessionInfo from './SessionInfo.svelte';
  import SkippedTable from './SkippedTable.svelte';
  import TradesTable from './TradesTable.svelte';
  import WithholdingTable from './WithholdingTable.svelte';

  import DeleteConfirm from '#lib/components/DeleteConfirm.svelte';
  import { db, type SessionRecord } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import {
    isCarryInCostMissing,
    isCarryInIgnored,
  } from '#lib/services/carry-in.js';
  import { describeImportWarning } from '#lib/services/import-warnings.js';
  import {
    deriveImportWarnings,
    mergeImportWarnings,
  } from '#lib/services/import.js';
  import {
    needsSchwabFmvNotice,
    symbolsMissingIncentiveRegime,
  } from '#lib/services/incentive.js';
  import { updateSession } from '#lib/services/session.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { sessionState } from '#lib/state/session.svelte.js';
  import { skippedRowsStore } from '#lib/state/skipped-rows.svelte.js';
  import { useLiveQuery } from '#lib/utils/live-query.svelte.js';
  import {
    parseTransferPrefill,
    TRANSFER_HASH,
    type TransferPrefill,
  } from '#lib/utils/transfer-link.js';
  import { useSessionBootstrap } from '#lib/utils/use-session-bootstrap.svelte.js';

  pageTitle.set(m.page_data());

  // `/data#carry-in` (linked from the dashboard and tax form) opens that tab.
  let dataTab: TabId = $state('trades');
  // `/data?…#transfer` (from a transfer warning) opens "Add transfer" prefilled.
  let transferPrefill: TransferPrefill | undefined = $state(undefined);
  function syncTabFromHash() {
    if (window.location.hash === '#carry-in') dataTab = 'carryIn';
    if (window.location.hash === TRANSFER_HASH) {
      dataTab = 'corporateActions';
      transferPrefill = parseTransferPrefill(window.location.search);
    }
  }
  function clearTransferLink() {
    transferPrefill = undefined;
    if (window.location.hash === TRANSFER_HASH) {
      history.replaceState(history.state, '', window.location.pathname);
    }
  }
  $effect(syncTabFromHash);

  type SessionWithImportWarnings = SessionRecord & {
    importWarnings?: ImportWarning[] | undefined;
  };

  // --- Session state (drive liveQuery here, sync into shared state) ---
  const bootstrap = useSessionBootstrap();
  const sessions = $derived(bootstrap.sessions);
  const activeSessionId = $derived(bootstrap.activeSessionId);
  const activeSession = $derived(
    bootstrap.activeSession as SessionWithImportWarnings | undefined,
  );

  // --- Tab counts (reactive) ---
  interface TabCounts {
    trades: number;
    dividends: number;
    withholding: number;
    corporateActions: number;
    creditInterest: number;
    carryIn: number;
    otherCosts: number;
  }

  const allCounts = useLiveQuery<TabCounts>(
    async () => {
      if (!activeSessionId) {
        return {
          trades: 0,
          dividends: 0,
          withholding: 0,
          corporateActions: 0,
          creditInterest: 0,
          carryIn: 0,
          otherCosts: 0,
        };
      }
      const [
        trades,
        dividends,
        withholding,
        corporateActions,
        creditInterest,
        carryIn,
        otherCosts,
      ] = await Promise.all([
        db.trades.where('sessionId').equals(activeSessionId).count(),
        db.dividends.where('sessionId').equals(activeSessionId).count(),
        db.withholdingTaxes.where('sessionId').equals(activeSessionId).count(),
        db.corporateActions.where('sessionId').equals(activeSessionId).count(),
        db.creditInterests.where('sessionId').equals(activeSessionId).count(),
        db.carryInPositions.where('sessionId').equals(activeSessionId).count(),
        db.otherCosts.where('sessionId').equals(activeSessionId).count(),
      ]);
      return {
        trades,
        dividends,
        withholding,
        corporateActions,
        creditInterest,
        carryIn,
        otherCosts,
      };
    },
    { deps: () => activeSessionId },
  );
  // Carry-ins without an acquisition cost (imported from MTM or legacy rows),
  // except rows the last calculation did not use.
  const carryInsMissingCost = useLiveQuery<string[]>(
    async () => {
      if (!activeSessionId) return [];
      const [rows, summary] = await Promise.all([
        db.carryInPositions
          .where('sessionId')
          .equals(activeSessionId)
          .toArray(),
        db.taxSummaries.get(activeSessionId),
      ]);
      const warnings = summary?.carryInWarnings ?? [];
      return [
        ...new Set(
          rows
            .filter(
              (row) =>
                isCarryInCostMissing(row) && !isCarryInIgnored(row, warnings),
            )
            .map((row) => row.symbol),
        ),
      ];
    },
    { deps: () => activeSessionId },
  );
  // RSU / ESPP lots without a chosen regime make the result a draft.
  const incentiveMissingRegime = useLiveQuery<string[]>(
    async () => {
      if (!activeSessionId) return [];
      return symbolsMissingIncentiveRegime(
        await db.trades.where('sessionId').equals(activeSessionId).toArray(),
      );
    },
    { deps: () => activeSessionId },
  );
  const schwabFmvNotice = useLiveQuery<boolean>(
    async () => {
      if (!activeSessionId) return false;
      const session = await db.sessions.get(activeSessionId);
      if (!session || session.schwabFmvNoticeDismissed) return false;
      return needsSchwabFmvNotice({
        files: session.files,
        trades: await db.trades
          .where('sessionId')
          .equals(activeSessionId)
          .toArray(),
      });
    },
    { deps: () => activeSessionId },
  );
  const inMemorySkippedRows = $derived(
    activeSessionId
      ? skippedRowsStore.getSkippedRows({ sessionId: activeSessionId })
      : [],
  );
  // Merge on read to tolerate pre-fix persisted data that may contain duplicate
  // (section, kind) entries from multiple file imports. Merge is idempotent.
  const persistedImportWarnings = $derived(
    mergeImportWarnings({ warnings: activeSession?.importWarnings ?? [] }),
  );
  const importWarnings = $derived(
    inMemorySkippedRows.length > 0
      ? deriveImportWarnings({ skippedRows: inMemorySkippedRows })
      : persistedImportWarnings,
  );
  const skippedCount = $derived(
    activeSessionId
      ? inMemorySkippedRows.length > 0
        ? inMemorySkippedRows.length
        : importWarnings.reduce((sum, warning) => sum + warning.rowCount, 0)
      : 0,
  );

  const counts = $derived({
    trades: allCounts.current?.trades ?? 0,
    dividends: allCounts.current?.dividends ?? 0,
    interest: allCounts.current?.creditInterest ?? 0,
    withholding: allCounts.current?.withholding ?? 0,
    corporateActions: allCounts.current?.corporateActions ?? 0,
    carryIn: allCounts.current?.carryIn ?? 0,
    otherCosts: allCounts.current?.otherCosts ?? 0,
    skipped: skippedCount,
  });

  // Every table that can produce income on its own: a refund of withholding tax
  // is added back (art. 45 ust. 3a) and a merger can pay cash.
  const hasData = $derived(
    counts.trades +
      counts.dividends +
      counts.interest +
      counts.withholding +
      counts.corporateActions >
      0,
  );
  const queryFailed = $derived(
    [
      allCounts,
      carryInsMissingCost,
      incentiveMissingRegime,
      schwabFmvNotice,
    ].some((query) => query.error !== undefined),
  );

  // --- Dialogs ---
  let showDeleteSessionConfirm = $state(false);

  async function handleCreateSession(year: number) {
    await sessionState.createSession(year);
  }

  async function handleDeleteSession() {
    const deletedSessionId = activeSessionId;
    await sessionState.deleteSession();
    if (deletedSessionId) {
      skippedRowsStore.clearSkippedRows({ sessionId: deletedSessionId });
    }
    showDeleteSessionConfirm = false;
  }
</script>

<svelte:window onhashchange={syncTabFromHash} />

<h1 class="sr-only">{m.page_data()}</h1>

{#if sessions.length === 0}
  <div class="flex flex-col items-center justify-center py-24 text-center">
    <EmptyState message={m.data_no_sessions()} />
    <div class="mt-4">
      <SessionBar
        {sessions}
        {activeSessionId}
        onselect={(id) => sessionState.setActiveSession(id)}
        oncreate={handleCreateSession}
      />
    </div>
  </div>
{:else}
  <div class="space-y-4">
    <SessionBar
      {sessions}
      {activeSessionId}
      onselect={(id) => sessionState.setActiveSession(id)}
      oncreate={handleCreateSession}
      ondelete={() => (showDeleteSessionConfirm = true)}
    />

    {#if activeSession}
      <SessionInfo files={activeSession.files} />

      <ActionBar
        sessionId={activeSession.id}
        session={activeSession}
        {hasData}
      />

      {#if queryFailed}
        <p role="alert" class="text-sm text-red-600 dark:text-red-400">
          {m.tradeinput_query_failed()}
        </p>
      {/if}

      {#if activeSession.year >= 2027}
        <p class="text-xs text-slate-500 dark:text-slate-400">
          {m.tradeinput_oki_notice()}
        </p>
      {/if}

      {#if importWarnings.length > 0}
        <details
          class="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
        >
          <summary class="cursor-pointer font-medium">
            {m.data_skipped_banner()} -
            {m.data_skipped_banner_detail({
              count: String(
                importWarnings.reduce(
                  (sum, warning) => sum + warning.rowCount,
                  0,
                ),
              ),
              sectionCount: String(
                new Set(importWarnings.map((warning) => warning.section)).size,
              ),
            })}
          </summary>
          <ul class="mt-2 list-disc space-y-1 pl-5 text-xs">
            {#each importWarnings as warning, i (i)}
              <li>{describeImportWarning({ warning })}</li>
            {/each}
          </ul>
        </details>
      {/if}

      {#if (carryInsMissingCost.current ?? []).length > 0}
        <div
          class="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
        >
          {m.import_warning_carry_in_cost_missing({
            symbols: (carryInsMissingCost.current ?? []).join(', '),
          })}
        </div>
      {/if}

      {#if (incentiveMissingRegime.current ?? []).length > 0}
        <div
          class="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
        >
          {m.import_warning_incentive_regime_missing({
            symbols: (incentiveMissingRegime.current ?? []).join(', '),
          })}
        </div>
      {/if}

      {#if activeSession.perAccountFifoNoticePending}
        <div
          role="status"
          class="flex items-start justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200"
        >
          <span>{m.data_per_account_fifo_notice()}</span>
          <button
            aria-label={m.data_per_account_fifo_dismiss_label()}
            onclick={() =>
              updateSession({
                id: activeSession.id,
                changes: { perAccountFifoNoticePending: false },
              })
            }
            class="shrink-0 rounded-md px-2 py-1 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-800/40"
          >
            {m.data_per_account_fifo_dismiss()}
          </button>
        </div>
      {/if}

      {#if schwabFmvNotice.current}
        <div
          class="flex items-start justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-200"
        >
          <span>{m.data_schwab_fmv_notice()}</span>
          <button
            onclick={() =>
              updateSession({
                id: activeSession.id,
                changes: { schwabFmvNoticeDismissed: true },
              })
            }
            class="shrink-0 rounded-md px-2 py-1 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-800/40"
          >
            {m.data_incentive_dismiss()}
          </button>
        </div>
      {/if}

      <DataTabs bind:activeTab={dataTab} {counts}>
        {#snippet children(tab)}
          {#if tab === 'trades'}
            <TradesTable
              sessionId={activeSession.id}
              sessionYear={activeSession.year}
            />
          {:else if tab === 'dividends'}
            <DividendsTable
              sessionId={activeSession.id}
              sessionYear={activeSession.year}
            />
          {:else if tab === 'interest'}
            <CreditInterestTable sessionId={activeSession.id} />
          {:else if tab === 'withholding'}
            <WithholdingTable sessionId={activeSession.id} />
          {:else if tab === 'corporateActions'}
            <CorporateActionsTable
              sessionId={activeSession.id}
              sessionYear={activeSession.year}
              prefill={transferPrefill}
              onprefillused={clearTransferLink}
            />
          {:else if tab === 'carryIn'}
            <CarryInTable
              sessionId={activeSession.id}
              sessionYear={activeSession.year}
            />
          {:else if tab === 'otherCosts'}
            <OtherCostsTable sessionId={activeSession.id} />
          {:else if tab === 'skipped'}
            <SkippedTable sessionId={activeSession.id} />
          {/if}
        {/snippet}
      </DataTabs>

      <CountryMappingTable
        sessionId={activeSession.id}
        sessionYear={activeSession.year}
      />

      <DeleteConfirm
        message={m.data_delete_session_confirm()}
        open={showDeleteSessionConfirm}
        onconfirm={handleDeleteSession}
        oncancel={() => (showDeleteSessionConfirm = false)}
      />
    {/if}
  </div>
{/if}
