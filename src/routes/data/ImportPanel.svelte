<script lang="ts">
  import { ChevronDown, ChevronUp } from '@lucide/svelte';

  import { supportedBrokers } from '../../core/parsers/registry.js';
  import { BrokerId } from '../../core/types.js';

  import { m } from '#lib/paraglide/messages.js';
  import { importFiles } from '#lib/services/import-files.js';
  import type { ImportFileResult } from '#lib/services/import-files.js';
  import { skippedRowsStore } from '#lib/state/skipped-rows.svelte.js';
  import { formatDate } from '#lib/utils/format-date.js';

  let {
    sessionId,
  }: {
    sessionId: string;
  } = $props();

  let open = $state(false);

  const brokers = supportedBrokers();

  let selectedBroker: BrokerId = $state(
    brokers[0]?.id ?? BrokerId.InteractiveBrokers,
  );
  let files: FileList | null = $state(null);
  const acceptedExtensions = $derived(
    brokers.find((b) => b.id === selectedBroker)?.fileExtensions.join(',') ??
      '.csv',
  );
  let importing = $state(false);
  let results: ImportFileResult[] = $state([]);

  function toggle() {
    open = !open;
    if (open) {
      results = [];
      files = null;
      importing = false;
    }
  }

  async function handleImport() {
    if (!files || files.length === 0) return;
    importing = true;
    results = await importFiles({
      sessionId,
      brokerId: selectedBroker,
      files,
    });
    for (const result of results) {
      if (result.skippedRows.length > 0) {
        skippedRowsStore.addSkippedRows({
          sessionId,
          rows: result.skippedRows,
        });
      }
    }
    importing = false;
  }

  const hasResults = $derived(results.length > 0);
</script>

<div>
  <button
    onclick={toggle}
    class="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
  >
    {#if open}
      <ChevronUp size={16} />
    {:else}
      <ChevronDown size={16} />
    {/if}
    {m.data_import_csv()}
  </button>

  {#if open}
    <div
      class="mt-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800"
    >
      <h3 class="mb-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
        {m.data_import_title()}
      </h3>

      {#if !hasResults}
        <div class="space-y-4">
          <div>
            <label
              for="broker-select"
              class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              {m.data_import_broker()}
            </label>
            <select
              id="broker-select"
              bind:value={selectedBroker}
              class="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-slate-200"
            >
              {#each brokers as broker (broker.id)}
                <option value={broker.id}>{broker.name}</option>
              {/each}
            </select>
          </div>

          <div>
            <label
              for="file-input"
              class="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              {m.data_import_select_files()}
            </label>
            <input
              id="file-input"
              type="file"
              accept={acceptedExtensions}
              multiple
              onchange={(e) => {
                files = (e.target as HTMLInputElement).files;
              }}
              class="w-full text-sm text-slate-500 file:mr-4 file:rounded-md file:border-0 file:bg-blue-50 file:px-4 file:py-2 file:text-sm file:font-medium file:text-blue-700 hover:file:bg-blue-100 dark:text-slate-400 dark:file:bg-blue-900/30 dark:file:text-blue-300"
            />
            <p class="mt-1 text-xs text-slate-400">
              {m.data_import_drop_hint()}
            </p>
          </div>
        </div>

        <div class="mt-4 flex gap-3">
          <button
            onclick={handleImport}
            disabled={importing || !files || files.length === 0}
            class="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {#if importing}
              {m.data_import_processing()}
            {:else}
              {m.data_import_csv()}
            {/if}
          </button>
          <button
            onclick={toggle}
            class="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"
          >
            {m.data_cancel()}
          </button>
        </div>
      {:else}
        <div class="space-y-2">
          {#each results as result (result.fileName)}
            <div
              class="rounded-md p-3 text-sm {result.success
                ? 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-300'
                : 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-300'}"
            >
              {result.message}
              {#if
                result.success &&
                (result.incentiveSymbolsMissingRegime.length > 0 ||
                  result.sellToCover.length > 0)
              }
                <div
                  class="mt-3 space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
                >
                  {#if result.incentiveSymbolsMissingRegime.length > 0}
                    <div>
                      {m.import_warning_incentive_regime_missing({
                        symbols:
                          result.incentiveSymbolsMissingRegime.join(', '),
                      })}
                    </div>
                  {/if}
                  {#if result.sellToCover.length > 0}
                    <div>
                      {m.import_warning_sell_to_cover({
                        count: String(result.sellToCover.length),
                      })}
                      <ul class="list-disc pl-5">
                        {#each
                          result.sellToCover as item (item.symbol +
                          item.date.getTime())
                        }
                          <li>
                            {m.import_warning_sell_to_cover_item({
                              symbol: item.symbol,
                              date: formatDate(item.date),
                              shares: String(item.shares),
                            })}
                          </li>
                        {/each}
                      </ul>
                    </div>
                  {/if}
                </div>
              {/if}
              {#if result.success && result.warnings.length > 0}
                <div
                  class="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
                >
                  {#each
                    result.warnings as warning (warning.section +
                    '::' +
                    warning.kind)
                  }
                    <div>
                      {#if warning.kind === 'known-unsupported'}
                        {m.parse_warning_known_unsupported({
                          section: warning.section,
                          count: String(warning.rowCount),
                        })}
                      {:else if warning.kind === 'unknown'}
                        {m.parse_warning_unknown({
                          section: warning.section,
                          count: String(warning.rowCount),
                        })}
                      {:else}
                        {m.parse_warning_parse_failure({
                          section: warning.section,
                          count: String(warning.rowCount),
                        })}
                      {/if}
                    </div>
                  {/each}
                </div>
              {/if}
            </div>
          {/each}
        </div>
        <div class="mt-4">
          <button
            onclick={toggle}
            class="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {m.data_import_done()}
          </button>
        </div>
      {/if}
    </div>
  {/if}
</div>
