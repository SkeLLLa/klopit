<!-- src/routes/data/OtherCostsTable.svelte -->
<script lang="ts">
  import { Pencil, Plus, Trash2 } from '@lucide/svelte';

  import type { OtherCost } from '../../core/types.js';
  import EmptyState from './EmptyState.svelte';

  import DeleteConfirm from '#lib/components/DeleteConfirm.svelte';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { pickLegalSources } from '#lib/components/docs/sources.js';
  import { db, type OtherCostRecord } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import {
    addOtherCost,
    deleteOtherCost,
    updateOtherCost,
  } from '#lib/services/data.js';
  import { fromDateInput } from '#lib/utils/date-input.js';
  import {
    describeEntryError,
    parseNumberInput,
    type NumberInput,
  } from '#lib/utils/dividend-input.js';
  import { formatDate, toDateInput } from '#lib/utils/format-date.js';
  import { useLiveQuery } from '#lib/utils/live-query.svelte.js';

  let { sessionId }: { sessionId: string } = $props();

  const sources = pickLegalSources({
    keys: ['art23', 'kis716620', 'mfBrochure2026'],
  });

  const costs = useLiveQuery(
    () => db.otherCosts.where('sessionId').equals(sessionId).sortBy('date'),
    { deps: () => sessionId },
  );

  const kinds: { value: OtherCost['kind']; label: () => string }[] = [
    {
      value: 'margin-interest',
      label: () => m.othercost_kind_margin_interest(),
    },
    { value: 'account-fee', label: () => m.othercost_kind_account_fee() },
    { value: 'market-data', label: () => m.othercost_kind_market_data() },
  ];
  const kindLabel = (kind: OtherCost['kind']) =>
    kinds.find((k) => k.value === kind)?.label() ?? kind;

  // One form for both: `editingId` is null while adding.
  let formOpen = $state(false);
  let editingId: number | null = $state(null);
  let kind: OtherCost['kind'] = $state('margin-interest');
  let date = $state('');
  let amount: NumberInput = $state('');
  let currency = $state('USD');
  let note = $state('');
  let error = $state('');
  let deleteTarget: OtherCostRecord | null = $state(null);

  function openForm(row?: OtherCostRecord) {
    editingId = row?.id ?? null;
    kind = row?.kind ?? 'margin-interest';
    date = row ? toDateInput(row.date) : '';
    amount = row?.amount ?? '';
    currency = row?.currency ?? 'USD';
    note = row?.note ?? '';
    error = '';
    formOpen = true;
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const parsedDate = fromDateInput(date);
    if (!parsedDate) {
      error = m.tradeinput_date_invalid();
      return;
    }
    const cost: OtherCost = {
      kind,
      date: parsedDate,
      amount: parseNumberInput(amount) ?? NaN,
      currency,
      note,
    };
    try {
      if (editingId === null) await addOtherCost({ sessionId, cost });
      else await updateOtherCost({ id: editingId, cost });
      formOpen = false;
    } catch (e) {
      error = describeEntryError(e);
    }
  }

  async function handleDelete() {
    if (!deleteTarget?.id) return;
    if (deleteTarget.id === editingId) formOpen = false;
    await deleteOtherCost({ id: deleteTarget.id });
    deleteTarget = null;
  }

  const inputClass =
    'w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200';
  const labelClass =
    'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400';
</script>

<div>
  <div class="mb-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
    <p>{m.othercost_intro()}</p>
    <p>{m.othercost_intro_interest()}</p>
    <p>{m.othercost_intro_refused()}</p>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <a
        href={localizeHref('/docs/pit-38')}
        class="underline underline-offset-2"
      >
        {m.nav_docs_pit38()}
      </a>
      <GroundingLinks {sources} />
    </div>
  </div>

  {#if !formOpen}
    <div class="mb-3">
      <button
        type="button"
        onclick={() => openForm()}
        class="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
      >
        <Plus size={14} />
        {m.othercost_add()}
      </button>
    </div>
  {:else}
    <form
      onsubmit={handleSubmit}
      class="mb-3 space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50"
    >
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div>
          <label for="cost-kind" class={labelClass}>{m.othercost_kind()}</label>
          <select id="cost-kind" bind:value={kind} class={inputClass}>
            {#each kinds as option (option.value)}
              <option value={option.value}>{option.label()}</option>
            {/each}
          </select>
        </div>
        <div>
          <label for="cost-date" class={labelClass}>{m.othercost_date()}</label>
          <input
            id="cost-date"
            type="date"
            bind:value={date}
            class={inputClass}
          />
        </div>
        <div>
          <label for="cost-amount" class={labelClass}>{m.data_amount()}</label>
          <input
            id="cost-amount"
            type="number"
            step="any"
            min="0"
            bind:value={amount}
            class={inputClass}
          />
        </div>
        <div>
          <label for="cost-currency" class={labelClass}>
            {m.data_currency()}
          </label>
          <input
            id="cost-currency"
            type="text"
            maxlength="3"
            bind:value={currency}
            class={inputClass}
          />
        </div>
        <div>
          <label for="cost-note" class={labelClass}>{m.othercost_note()}</label>
          <input
            id="cost-note"
            type="text"
            bind:value={note}
            class={inputClass}
          />
        </div>
      </div>
      {#if error}<p role="alert" class="text-xs text-red-500">{error}</p>{/if}
      <div class="flex justify-end gap-2">
        <button
          type="button"
          onclick={() => (formOpen = false)}
          class="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"
        >
          {m.data_cancel()}
        </button>
        <button
          type="submit"
          class="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          {m.data_save()}
        </button>
      </div>
    </form>
  {/if}

  {#if !costs.current || costs.current.length === 0}
    <EmptyState message={m.othercost_empty()} />
  {:else}
    <div class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead>
          <tr
            class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
          >
            <th class="px-3 py-2">{m.othercost_kind()}</th>
            <th class="px-3 py-2">{m.othercost_date()}</th>
            <th class="px-3 py-2 text-right">{m.data_amount()}</th>
            <th class="px-3 py-2">{m.data_currency()}</th>
            <th class="px-3 py-2">{m.othercost_note()}</th>
            <th class="px-3 py-2">{m.data_actions()}</th>
          </tr>
        </thead>
        <tbody>
          {#each costs.current as row (row.id)}
            <tr
              class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
            >
              <td class="px-3 py-2 text-slate-900 dark:text-slate-100">
                {kindLabel(row.kind)}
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
              <td class="px-3 py-2 text-slate-500 dark:text-slate-400">
                {row.note ?? ''}
              </td>
              <td class="px-3 py-2">
                <div class="flex gap-1">
                  <button
                    type="button"
                    onclick={() => openForm(row)}
                    class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-700 dark:hover:text-slate-300"
                    aria-label={m.data_edit()}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onclick={() => (deleteTarget = row)}
                    class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                    aria-label={m.data_delete()}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </td>
            </tr>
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
