<script lang="ts">
  import type { SkippedRow } from '../../core/types.js';
  import RawRowModal from './RawRowModal.svelte';

  import { db } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import {
    describeImportWarning,
    importWarningDocsPath,
    warningsBeyondRows,
  } from '#lib/services/import-warnings.js';
  import { skippedRowsStore } from '#lib/state/skipped-rows.svelte.js';
  import { useLiveQuery } from '#lib/utils/live-query.svelte.js';
  import { kindLabel } from '#lib/utils/skipped-row.js';

  let { sessionId }: { sessionId: string } = $props();

  type SkippedTableRow = SkippedRow & {
    /** Set for a stored warning; 0 for a note that counts no rows. */
    rowCount?: number | undefined;
    docsPath?: string | undefined;
  };

  const sessionQuery = useLiveQuery(() => db.sessions.get(sessionId));
  const inMemoryRows = $derived(skippedRowsStore.getSkippedRows({ sessionId }));
  const otherWarnings = $derived(
    warningsBeyondRows({
      warnings: sessionQuery.current?.importWarnings ?? [],
      shownRows: inMemoryRows,
    }),
  );

  // Rows of this page visit one by one, everything else as stored.
  const rows: SkippedTableRow[] = $derived([
    ...inMemoryRows,
    ...otherWarnings.map((warning) => ({
      section: warning.section,
      kind: warning.kind,
      line: 0,
      rowCount: warning.rowCount,
      docsPath: importWarningDocsPath({ warning }),
      description: describeImportWarning({ warning }),
      rawLine: '',
    })),
  ]);

  const hasInMemoryRows = $derived(inMemoryRows.length > 0);
  let selectedRow: SkippedTableRow | null = $state(null);

  function formatValue(value?: string): string {
    return value && value.trim().length > 0 ? value : '—';
  }
</script>

{#if rows.length > 0}
  <div class="space-y-3">
    {#if otherWarnings.some((warning) => warning.rowCount > 0)}
      <div
        class="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
      >
        {m.data_skipped_empty_after_reload()}
      </div>
    {/if}

    <div class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead>
          <tr
            class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
          >
            <th class="px-3 py-2">{m.data_skipped_col_section()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_kind()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_line()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_asset_category()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_currency()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_symbol()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_datetime()}</th>
            <th class="px-3 py-2">{m.data_skipped_col_description()}</th>
            {#if hasInMemoryRows}
              <th class="px-3 py-2">
                <span class="sr-only">{m.data_skipped_raw_line_title()}</span>
              </th>
            {/if}
          </tr>
        </thead>
        <tbody>
          {#each rows as row, index (index)}
            <tr
              class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
            >
              <td
                class="px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-200"
              >
                {row.section}
              </td>
              <td class="px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
                <div class="flex flex-col gap-1">
                  <span>{row.rowCount === 0 ? '—' : kindLabel(row.kind)}</span>
                  {#if row.rowCount && row.rowCount > 1}
                    <span
                      class="inline-flex w-fit rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                    >
                      {row.rowCount}
                    </span>
                  {/if}
                </div>
              </td>
              <td class="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                {row.line > 0 ? row.line : '—'}
              </td>
              <td
                class="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300"
              >
                {formatValue(row.assetCategory)}
              </td>
              <td
                class="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300"
              >
                {formatValue(row.currency)}
              </td>
              <td
                class="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300"
              >
                {formatValue(row.symbol)}
              </td>
              <td
                class="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300"
              >
                {formatValue(row.datetime)}
              </td>
              <td class="px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                {row.description ?? '—'}
                {#if row.docsPath}
                  <a href={localizeHref(row.docsPath)} class="underline">
                    {m.importcheck_docs_link()}
                  </a>
                {/if}
              </td>
              {#if hasInMemoryRows}
                <td class="px-3 py-2 text-right">
                  {#if row.rowCount === undefined}
                    <button
                      type="button"
                      onclick={() => (selectedRow = row)}
                      class="whitespace-nowrap rounded px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30"
                    >
                      {m.importcheck_show_row()}
                    </button>
                  {/if}
                </td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
  <RawRowModal row={selectedRow} onclose={() => (selectedRow = null)} />
{:else}
  <div class="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
    —
  </div>
{/if}
