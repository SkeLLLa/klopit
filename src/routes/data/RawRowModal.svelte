<script lang="ts">
  import { X } from '@lucide/svelte';

  import type { SkippedRow } from '../../core/types.js';

  import { m } from '#lib/paraglide/messages.js';
  import { kindLabel } from '#lib/utils/skipped-row.js';

  let {
    row,
    onclose,
  }: {
    row: SkippedRow | null;
    onclose: () => void;
  } = $props();

  // `showModal` moves the focus in, keeps it there, closes on Escape and gives
  // the focus back to the button that opened the row.
  function showModal(dialog: HTMLDialogElement) {
    dialog.showModal();
  }
</script>

{#if row}
  <dialog
    {@attach showModal}
    {onclose}
    onclick={(e) => {
      // Only the backdrop: the content covers the rest of the dialog.
      if (e.target === e.currentTarget) e.currentTarget.close();
    }}
    aria-label="{row.section}: {m.data_skipped_raw_line_title()}"
    class="m-auto w-full max-w-3xl bg-transparent p-4 backdrop:bg-black/50"
  >
    <div
      class="max-h-[80vh] w-full max-w-3xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-800"
    >
      <div
        class="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-3 dark:border-slate-700"
      >
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {row.section}
            </span>
            <span
              class="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
            >
              {kindLabel(row.kind)}
            </span>
            {#if row.line}
              <span class="text-xs text-slate-500 dark:text-slate-400">
                {m.data_skipped_col_line()}: {row.line}
              </span>
            {/if}
          </div>
        </div>
        <button
          onclick={(e) => e.currentTarget.closest('dialog')?.close()}
          class="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-300"
          aria-label={m.data_cancel()}
        >
          <X size={18} />
        </button>
      </div>

      <div class="max-h-[60vh] space-y-4 overflow-auto p-4">
        {#if row.rawLine}
          <div>
            <p
              class="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              {m.data_skipped_raw_line_title()}
            </p>
            <pre
              class="overflow-x-auto rounded bg-slate-100 p-3 font-mono text-xs text-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >{row.rawLine}</pre>
          </div>
        {:else}
          <div
            class="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          >
            {m.data_skipped_empty_after_reload()}
          </div>
        {/if}

        <dl class="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt
              class="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              {m.data_skipped_col_section()}
            </dt>
            <dd class="font-mono text-slate-900 dark:text-slate-100">
              {row.section}
            </dd>
          </div>
          <div>
            <dt
              class="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              {m.data_skipped_col_kind()}
            </dt>
            <dd class="text-slate-900 dark:text-slate-100">
              {kindLabel(row.kind)}
            </dd>
          </div>
          <div>
            <dt
              class="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              {m.data_skipped_col_symbol()}
            </dt>
            <dd class="font-mono text-slate-900 dark:text-slate-100">
              {row.symbol ?? '—'}
            </dd>
          </div>
          <div>
            <dt
              class="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              {m.data_skipped_col_description()}
            </dt>
            <dd class="text-slate-900 dark:text-slate-100">
              {row.description ?? '—'}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  </dialog>
{/if}
