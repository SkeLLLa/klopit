<!-- src/routes/data/DividendsTable.svelte -->
<script lang="ts">
  import { Pencil, Trash2, Plus } from '@lucide/svelte';

  import { dividendMatchKey } from '../../core/tax/dividends.js';
  import DividendForm, { type DividendFormResult } from './DividendForm.svelte';
  import EmptyState from './EmptyState.svelte';

  import DeleteConfirm from '#lib/components/DeleteConfirm.svelte';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { pickLegalSources } from '#lib/components/docs/sources.js';
  import MissingIsinLookup from '#lib/components/ui/MissingIsinLookup.svelte';
  import { db, type DividendRecord } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { resolveDividendCountry } from '#lib/services/country-overrides.js';
  import {
    saveDividend,
    deleteDividend,
    listDividendWithholding,
  } from '#lib/services/data.js';
  import { describeEntryError } from '#lib/utils/dividend-input.js';
  import { formatDate } from '#lib/utils/format-date.js';
  import { useLiveQuery } from '#lib/utils/live-query.svelte.js';

  let {
    sessionId,
    sessionYear,
  }: { sessionId: string; sessionYear?: number | undefined } = $props();

  const dividends = useLiveQuery(
    () => db.dividends.where('sessionId').equals(sessionId).sortBy('date'),
    { deps: () => sessionId },
  );

  const withholding = useLiveQuery(
    () => listDividendWithholding({ sessionId }),
    { deps: () => sessionId },
  );

  const linked = (id: number | undefined) =>
    id === undefined
      ? undefined
      : withholding.current?.linkedByDividendId.get(id);
  const isImported = (row: DividendRecord) =>
    withholding.current?.unlinkedKeys.has(dividendMatchKey(row)) ?? false;
  const isLocked = (key: string) =>
    withholding.current?.unlinkedKeys.has(key) ?? false;
  const countryOf =
    (excludeDividendId?: number) => (symbol: string, isin: string) =>
      resolveDividendCountry({ sessionId, symbol, isin, excludeDividendId });

  const sources = pickLegalSources({ keys: ['art30a'] });

  let saveError = $state('');
  let showAddForm = $state(false);
  let editingId: number | null = $state(null);
  let deleteTarget: DividendRecord | null = $state(null);

  async function handleAdd(result: DividendFormResult) {
    saveError = '';
    try {
      await saveDividend({ sessionId, ...result });
      showAddForm = false;
    } catch (e) {
      saveError = describeEntryError(e);
    }
  }

  async function handleUpdate(id: number, result: DividendFormResult) {
    saveError = '';
    try {
      await saveDividend({ sessionId, id, ...result });
      editingId = null;
    } catch (e) {
      saveError = describeEntryError(e);
    }
  }

  async function handleDelete() {
    if (!deleteTarget?.id) return;
    await deleteDividend({ id: deleteTarget.id });
    deleteTarget = null;
  }
</script>

<div>
  <div
    class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400"
  >
    <a
      href={localizeHref('/docs/dividends/us-15-or-19')}
      class="underline underline-offset-2 hover:text-slate-700 dark:hover:text-slate-200"
    >
      {m.nav_docs_div_usa()}
    </a>
    <GroundingLinks {sources} />
  </div>
  {#if saveError}
    <p role="alert" class="mb-3 text-sm text-red-600 dark:text-red-400">
      {saveError}
    </p>
  {/if}
  {#if !showAddForm}
    <div class="mb-3">
      <button
        onclick={() => {
          saveError = '';
          showAddForm = true;
          editingId = null;
        }}
        class="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
      >
        <Plus size={14} />
        {m.data_add_dividend()}
      </button>
    </div>
  {:else}
    <div class="mb-3">
      <DividendForm
        defaultYear={sessionYear}
        withholdingLocked={isLocked}
        resolveCountry={countryOf()}
        onsave={handleAdd}
        oncancel={() => (showAddForm = false)}
      />
    </div>
  {/if}

  {#if !dividends.current || dividends.current.length === 0}
    <EmptyState message={m.data_empty_dividends()} />
  {:else}
    <div class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead>
          <tr
            class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
          >
            <th class="px-3 py-2">{m.data_symbol()}</th>
            <th class="px-3 py-2">{m.data_isin()}</th>
            <th class="px-3 py-2">{m.data_date()}</th>
            <th class="px-3 py-2 text-right">{m.data_amount()}</th>
            <th class="px-3 py-2">{m.data_currency()}</th>
            <th class="px-3 py-2 text-right">
              {m.data_dividend_withheld_column()}
            </th>
            <th class="px-3 py-2">{m.data_actions()}</th>
          </tr>
        </thead>
        <tbody>
          {#each dividends.current as row (row.id)}
            {#if editingId === row.id}
              <tr>
                <td colspan="7" class="p-2">
                  {#key editingId}
                    <DividendForm
                      initial={row}
                      defaultYear={sessionYear}
                      initialWithholding={
                        linked(row.id)
                          ? -(linked(row.id)?.amount ?? 0)
                          : undefined
                      }
                      withholdingLocked={isLocked}
                      resolveCountry={countryOf(row.id)}
                      onsave={(result) =>
                        handleUpdate(row.id as number, result)
                      }
                      oncancel={() => (editingId = null)}
                    />
                  {/key}
                </td>
              </tr>
            {:else}
              <tr
                class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
              >
                <td
                  class="px-3 py-2 font-medium text-slate-900 dark:text-slate-100"
                >
                  {row.symbol}
                </td>
                <td class="px-3 py-2 text-slate-500 dark:text-slate-400">
                  {#if row.isin}
                    {row.isin}
                  {:else}
                    <MissingIsinLookup symbol={row.symbol} />
                  {/if}
                </td>
                <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                  {formatDate(row.date)}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {row.amount.toFixed(2)}
                </td>
                <td class="px-3 py-2 text-slate-600 dark:text-slate-400">
                  {row.currency}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {#if linked(row.id)}
                    {(-(linked(row.id)?.amount ?? 0)).toFixed(2)}
                  {:else if isImported(row)}
                    <span class="text-xs text-slate-500 dark:text-slate-400">
                      {m.data_dividend_withheld_imported()}
                    </span>
                  {/if}
                </td>
                <td class="px-3 py-2">
                  <div class="flex gap-1">
                    <button
                      onclick={() => {
                        saveError = '';
                        editingId = row.id as number;
                        showAddForm = false;
                      }}
                      class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300"
                      aria-label={m.data_edit()}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      onclick={() => (deleteTarget = row)}
                      class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                      aria-label={m.data_delete()}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  <DeleteConfirm
    message={m.data_delete_row_confirm()}
    open={deleteTarget !== null}
    onconfirm={handleDelete}
    oncancel={() => (deleteTarget = null)}
  />
</div>
