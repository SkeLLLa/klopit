<!-- src/routes/data/CorporateActionsTable.svelte -->
<script lang="ts">
  import { Pencil, Plus, Trash2 } from '@lucide/svelte';
  import { untrack } from 'svelte';

  import type { CorporateAction, MergerTreatment } from '../../core/types.js';
  import AccountField from './AccountField.svelte';
  import EmptyState from './EmptyState.svelte';
  import TransferForm from './TransferForm.svelte';

  import DeleteConfirm from '#lib/components/DeleteConfirm.svelte';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { pickLegalSources } from '#lib/components/docs/sources.js';
  import MissingIsinLookup from '#lib/components/ui/MissingIsinLookup.svelte';
  import { db, type CorporateActionRecord } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { listSessionAccounts } from '#lib/services/accounts.js';
  import {
    addTransfer,
    updateCorporateAction,
    deleteCorporateAction,
    suggestMergerTreatment,
  } from '#lib/services/data.js';
  import { formatAccount } from '#lib/utils/account.js';
  import { fromDatetimeLocal } from '#lib/utils/date-input.js';
  import {
    describeEntryError,
    parseNumberInput,
    type NumberInput,
  } from '#lib/utils/dividend-input.js';
  import { formatDatetime, toDatetimeLocal } from '#lib/utils/format-date.js';
  import { useLiveQuery } from '#lib/utils/live-query.svelte.js';
  import type { TransferPrefill } from '#lib/utils/transfer-link.js';

  let {
    sessionId,
    sessionYear,
    prefill,
    onprefillused,
  }: {
    sessionId: string;
    sessionYear?: number | undefined;
    /** Opens the "Add transfer" form with these values (from a warning link). */
    prefill?: TransferPrefill | undefined;
    onprefillused?: (() => void) | undefined;
  } = $props();

  const records = useLiveQuery(
    () =>
      db.corporateActions
        .where('sessionId')
        .equals(sessionId)
        .sortBy('datetime'),
    { deps: () => sessionId },
  );

  const accounts = useLiveQuery(() => listSessionAccounts({ sessionId }), {
    deps: () => sessionId,
  });

  const sources = pickLegalSources({
    keys: ['art22', 'art24', 'art30a', 'kis718309'],
  });

  const hasMerger = $derived(
    (records.current ?? []).some((row) => row.type === 'merger'),
  );

  const showAccount = $derived((accounts.current?.length ?? 0) > 1);

  function formatCashProceeds(row: CorporateActionRecord): string {
    if (row.cashTotalProceeds !== undefined && row.cashTotalProceeds > 0) {
      return `${row.cashCurrency ?? ''} ${row.cashTotalProceeds.toFixed(2)}`;
    }
    return '';
  }

  // Each opening gets a fresh form: `formKey` re-creates it for a new prefill.
  let showAddForm = $state(false);
  let addSeed: TransferPrefill | undefined = $state(undefined);
  let formKey = $state(0);
  let editingTransferId: number | null = $state(null);

  $effect(() => {
    const seed = prefill;
    if (!seed) return;
    untrack(() => {
      addSeed = seed;
      showAddForm = true;
      editingTransferId = null;
      editingId = null;
      formKey += 1;
      onprefillused?.();
    });
  });

  async function handleAddTransfer(transfer: CorporateAction) {
    await addTransfer({ sessionId, transfer });
    showAddForm = false;
    addSeed = undefined;
  }

  async function handleUpdateTransfer(id: number, transfer: CorporateAction) {
    await updateCorporateAction({ id, changes: transfer });
    editingTransferId = null;
  }

  function transferSeed(row: CorporateActionRecord): TransferPrefill {
    return {
      fromAccount: row.fromAccount,
      toAccount: row.toAccount,
      quantity: row.quantity,
      symbol: row.symbol,
      isin: row.isin,
      datetime: row.datetime,
    };
  }

  let editingId: number | null = $state(null);
  let editType: 'stock-split' | 'merger' = $state('stock-split');
  let editSymbol = $state('');
  let editIsin = $state('');
  let editDatetime = $state('');
  let editNumerator: NumberInput = $state('');
  let editDenominator: NumberInput = $state('');
  let editTargetSymbol = $state('');
  let editTargetIsin = $state('');
  let editConversionRatio = $state('');
  let editCashPerShare = $state('');
  let editCashCurrency = $state('');
  let editNewSharesValue: NumberInput = $state('');
  // No preselection: the user has to choose.
  let editTreatment: MergerTreatment | '' = $state('');
  let neutralConfirmed = $state(false);
  let editError = $state('');
  let editAccount: string | undefined = $state(undefined);
  let deleteTarget: CorporateActionRecord | null = $state(null);

  function startEdit(row: CorporateActionRecord) {
    if (row.type === 'transfer') {
      showAddForm = false;
      editingId = null;
      editingTransferId = row.id as number;
      return;
    }
    editingTransferId = null;
    editingId = row.id as number;
    editType = row.type;
    editSymbol = row.symbol;
    editIsin = row.isin ?? '';
    editDatetime = toDatetimeLocal(row.datetime);
    editNumerator = String(row.numerator);
    editDenominator = String(row.denominator);
    editTargetSymbol = row.targetSymbol ?? '';
    editTargetIsin = row.targetIsin ?? '';
    editConversionRatio = String(row.conversionRatio ?? '');
    editCashPerShare = String(row.cashPerShare ?? '');
    editCashCurrency = row.cashCurrency ?? '';
    editNewSharesValue = row.newSharesValue;
    editTreatment = row.mergerTreatment ?? '';
    neutralConfirmed = row.mergerTreatment === 'neutral';
    editError = '';
    editAccount = row.account;
  }

  async function saveEdit() {
    if (editingId === null) return;
    const datetime = fromDatetimeLocal(editDatetime);
    if (!datetime) {
      editError = m.tradeinput_date_invalid();
      return;
    }
    const isMerger = editType === 'merger';
    if (isMerger && editTreatment === 'neutral' && !neutralConfirmed) {
      editError = m.merger_neutral_confirm_required();
      return;
    }
    // The value is converted with the NBP rate of this currency.
    if (
      isMerger &&
      (parseNumberInput(editNewSharesValue) ?? 0) > 0 &&
      !editCashCurrency.trim()
    ) {
      editError = m.calc_merger_currency_missing();
      return;
    }
    // Only a split is calculated from these two numbers.
    const numerator = parseNumberInput(editNumerator);
    const denominator = parseNumberInput(editDenominator);
    if (!isMerger && !((numerator ?? 0) > 0 && (denominator ?? 0) > 0)) {
      editError = m.data_split_ratio_invalid();
      return;
    }
    try {
      await updateCorporateAction({
        id: editingId,
        changes: {
          type: editType,
          symbol: editSymbol.trim().toUpperCase(),
          isin: editIsin.trim() || undefined,
          datetime,
          numerator: numerator ?? 0,
          denominator: denominator ?? 0,
          targetSymbol: editTargetSymbol.trim().toUpperCase() || undefined,
          targetIsin: editTargetIsin.trim() || undefined,
          conversionRatio: parseFloat(editConversionRatio) || undefined,
          cashPerShare: parseFloat(editCashPerShare) || undefined,
          cashCurrency: editCashCurrency.trim().toUpperCase() || undefined,
          account: editAccount,
          ...(isMerger
            ? {
                newSharesValue: parseNumberInput(editNewSharesValue),
                mergerTreatment: editTreatment || undefined,
              }
            : {}),
        },
      });
      editingId = null;
    } catch (e) {
      editError = describeEntryError(e);
    }
  }

  async function confirmTaxable(id: number) {
    await updateCorporateAction({
      id,
      changes: { mergerTreatment: 'taxable' },
    });
  }

  async function handleDelete() {
    if (!deleteTarget?.id) return;
    await deleteCorporateAction({ id: deleteTarget.id });
    deleteTarget = null;
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') saveEdit();
    if (e.key === 'Escape') editingId = null;
  }
</script>

<div>
  {#if !showAddForm}
    <div class="mb-3">
      <button
        onclick={() => {
          addSeed = undefined;
          showAddForm = true;
          editingId = null;
          editingTransferId = null;
          formKey += 1;
        }}
        class="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
      >
        <Plus size={14} />
        {m.data_add_transfer()}
      </button>
    </div>
  {:else}
    <div class="mb-3">
      {#key formKey}
        <TransferForm
          initial={addSeed}
          defaultYear={sessionYear}
          accounts={accounts.current ?? []}
          onsave={handleAddTransfer}
          oncancel={() => (showAddForm = false)}
        />
      {/key}
    </div>
  {/if}

  {#if hasMerger}
    <details
      class="mb-3 rounded-md border border-slate-200 p-3 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
    >
      <summary class="cursor-pointer font-medium">
        {m.merger_guide_summary()}
      </summary>
      <div class="mt-2 space-y-2">
        <p>{m.merger_guide_neutral()}</p>
        <p>{m.merger_guide_taxable()}</p>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <a
            href={`${localizeHref('/docs/ibkr')}#mergers`}
            class="underline underline-offset-2"
          >
            {m.docs_legal_merger_title()}
          </a>
          <a
            href={localizeHref('/docs/pit-38')}
            class="underline underline-offset-2"
          >
            {m.nav_docs_pit38()}
          </a>
          <GroundingLinks {sources} />
        </div>
      </div>
    </details>
  {/if}

  {#if !records.current || records.current.length === 0}
    <EmptyState message={m.data_empty_corporate_actions()} />
  {:else}
    <div class="overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead>
          <tr
            class="border-b border-slate-200 text-xs font-medium uppercase tracking-wider text-slate-500 dark:border-slate-700 dark:text-slate-400"
          >
            <th class="px-3 py-2">{m.data_type()}</th>
            <th class="px-3 py-2">{m.data_symbol()}</th>
            <th class="px-3 py-2">{m.data_isin()}</th>
            <th class="px-3 py-2">{m.data_datetime()}</th>
            {#if showAccount}<th class="px-3 py-2">{m.data_account()}</th>{/if}
            <th class="px-3 py-2">{m.data_details()}</th>
            <th class="px-3 py-2 text-right">{m.data_cash_proceeds()}</th>
            <th class="px-3 py-2">{m.data_actions()}</th>
          </tr>
        </thead>
        <tbody>
          {#each records.current as row (row.id)}
            {#if editingTransferId === row.id}
              <tr class="border-b border-slate-100 dark:border-slate-800">
                <td colspan={showAccount ? 8 : 7} class="px-3 py-2">
                  <TransferForm
                    initial={transferSeed(row)}
                    accounts={accounts.current ?? []}
                    onsave={(transfer) =>
                      handleUpdateTransfer(row.id as number, transfer)
                    }
                    oncancel={() => (editingTransferId = null)}
                  />
                </td>
              </tr>
            {:else if editingId === row.id}
              <tr class="border-b border-slate-100 dark:border-slate-800">
                <td class="px-3 py-2">
                  <select
                    aria-label={m.data_type()}
                    bind:value={editType}
                    class="rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="stock-split">stock-split</option>
                    <option value="merger">merger</option>
                  </select>
                </td>
                <td class="px-3 py-2">
                  <input
                    type="text"
                    aria-label={m.data_symbol()}
                    bind:value={editSymbol}
                    onkeydown={handleKeydown}
                    class="w-full rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </td>
                <td class="px-3 py-2">
                  <input
                    type="text"
                    aria-label={m.data_isin()}
                    bind:value={editIsin}
                    onkeydown={handleKeydown}
                    class="w-full rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </td>
                <td class="px-3 py-2">
                  <input
                    type="datetime-local"
                    aria-label={m.data_datetime()}
                    bind:value={editDatetime}
                    onkeydown={handleKeydown}
                    class="w-full rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  />
                </td>
                {#if showAccount}
                  <td class="px-3 py-2">
                    <AccountField
                      id="ca-account"
                      accounts={accounts.current ?? []}
                      value={editAccount}
                      onchange={(v) => (editAccount = v)}
                      compact
                    />
                  </td>
                {/if}
                <td class="px-3 py-2">
                  {#if editType === 'stock-split'}
                    <div class="flex items-center gap-1">
                      <input
                        type="number"
                        step="any"
                        aria-label="Split numerator"
                        bind:value={editNumerator}
                        onkeydown={handleKeydown}
                        class="w-16 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                      />
                      <span class="text-slate-400">for</span>
                      <input
                        type="number"
                        step="any"
                        aria-label="Split denominator"
                        bind:value={editDenominator}
                        onkeydown={handleKeydown}
                        class="w-16 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                      />
                    </div>
                  {:else}
                    <div class="flex flex-col gap-1">
                      <div class="flex items-center gap-1">
                        <input
                          type="text"
                          aria-label="Target symbol"
                          bind:value={editTargetSymbol}
                          placeholder="Target symbol"
                          onkeydown={handleKeydown}
                          class="w-20 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        />
                        <input
                          type="text"
                          aria-label="Target ISIN"
                          bind:value={editTargetIsin}
                          placeholder="Target ISIN"
                          onkeydown={handleKeydown}
                          class="w-32 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        />
                      </div>
                      <div class="flex items-center gap-1">
                        <input
                          type="number"
                          step="any"
                          aria-label="Conversion numerator"
                          bind:value={editNumerator}
                          placeholder="Num"
                          onkeydown={handleKeydown}
                          class="w-20 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        />
                        <span class="text-xs text-slate-400">for</span>
                        <input
                          type="number"
                          step="any"
                          aria-label="Conversion denominator"
                          bind:value={editDenominator}
                          placeholder="Den"
                          onkeydown={handleKeydown}
                          class="w-20 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        />
                      </div>
                      <div class="flex items-center gap-1">
                        <input
                          type="text"
                          aria-label={m.calc_merger_currency()}
                          title={m.calc_merger_currency()}
                          maxlength="3"
                          bind:value={editCashCurrency}
                          placeholder="USD"
                          onkeydown={handleKeydown}
                          class="w-14 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        />
                        <input
                          type="number"
                          step="any"
                          aria-label="Cash per share"
                          bind:value={editCashPerShare}
                          placeholder="Cash/share"
                          onkeydown={handleKeydown}
                          class="w-24 rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        />
                      </div>
                      <label
                        class="flex flex-col gap-0.5 text-xs text-slate-500 dark:text-slate-400"
                        title={m.merger_new_shares_value_hint()}
                      >
                        {m.merger_new_shares_value()}
                        <input
                          type="number"
                          step="any"
                          min="0"
                          bind:value={editNewSharesValue}
                          onkeydown={handleKeydown}
                          class="rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        />
                        <span>{m.merger_new_shares_value_hint()}</span>
                      </label>
                      <label
                        class="flex flex-col gap-0.5 text-xs text-slate-500 dark:text-slate-400"
                      >
                        {m.merger_treatment()}
                        <select
                          bind:value={editTreatment}
                          class="rounded border border-slate-300 px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <option value="">{m.merger_unset()}</option>
                          <option value="neutral">{m.merger_neutral()}</option>
                          <option value="taxable">{m.merger_taxable()}</option>
                        </select>
                      </label>
                      <a
                        href={`${localizeHref('/docs/ibkr')}#mergers`}
                        class="self-start text-xs underline underline-offset-2"
                      >
                        {m.merger_guide_summary()}
                      </a>
                      {#if editTreatment === 'neutral'}
                        <label
                          class="flex max-w-sm items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                        >
                          <input
                            type="checkbox"
                            bind:checked={neutralConfirmed}
                            class="mt-0.5"
                          />
                          <span>{m.merger_neutral_confirm()}</span>
                        </label>
                      {:else if
                        editTreatment === 'taxable' &&
                        parseNumberInput(editNewSharesValue) === undefined
                      }
                        <p
                          class="max-w-sm text-xs text-amber-700 dark:text-amber-300"
                        >
                          {m.merger_value_missing()}
                        </p>
                      {/if}
                    </div>
                  {/if}
                </td>
                <td class="px-3 py-2"></td>
                <td class="px-3 py-2">
                  <div class="flex gap-1">
                    <button
                      onclick={saveEdit}
                      class="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                    >
                      {m.data_save()}
                    </button>
                    <button
                      onclick={() => (editingId = null)}
                      class="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      {m.data_cancel()}
                    </button>
                  </div>
                  {#if editError}
                    <span role="alert" class="text-xs text-red-500">
                      {editError}
                    </span>
                  {/if}
                </td>
              </tr>
            {:else}
              <tr
                class="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
              >
                <td class="px-3 py-2">
                  <span
                    class="inline-flex rounded-full bg-purple-100 px-2 py-0.5 text-xs font-medium text-purple-700 dark:bg-purple-900/30 dark:text-purple-400"
                  >
                    {row.type === 'transfer'
                      ? m.data_type_transfer()
                      : row.type}
                  </span>
                </td>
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
                  {formatDatetime(row.datetime)}
                </td>
                {#if showAccount}
                  <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                    {row.type === 'transfer'
                      ? ''
                      : row.account
                        ? formatAccount(row.account)
                        : ''}
                  </td>
                {/if}
                <td class="px-3 py-2 text-slate-600 dark:text-slate-300">
                  {#if row.type === 'stock-split'}
                    <span class="tabular-nums">
                      {row.numerator} for {row.denominator}
                    </span>
                  {:else if row.type === 'transfer'}
                    <span class="tabular-nums">
                      {m.data_transfer_details({
                        quantity: String(row.quantity ?? ''),
                        from: row.fromAccount
                          ? formatAccount(row.fromAccount)
                          : '?',
                        to: row.toAccount ? formatAccount(row.toAccount) : '?',
                      })}
                    </span>
                  {:else}
                    <div class="flex flex-col gap-0.5">
                      <span>
                        <span
                          class="font-medium text-slate-900 dark:text-slate-100"
                        >
                          {row.symbol}
                        </span>
                        <span class="text-slate-400 mx-1">&rarr;</span>
                        <span
                          class="font-medium text-slate-900 dark:text-slate-100"
                        >
                          {row.targetSymbol ?? row.targetIsin ?? '?'}
                        </span>
                      </span>
                      <span class="text-xs tabular-nums">
                        {m.data_merger_ratio()}: {row.numerator}/{
                          row.denominator
                        }
                        <span class="text-slate-400 mx-0.5">=</span>
                        {(row.conversionRatio ?? 0).toFixed(6)} shares
                      </span>
                      {#if row.cashPerShare}
                        <span
                          class="text-xs tabular-nums text-amber-600 dark:text-amber-400"
                        >
                          + {row.cashCurrency ?? ''}
                          {row.cashPerShare.toFixed(4)}/share
                          <span class="text-slate-400 ml-1">
                            ({m.data_merger_taxable()})
                          </span>
                        </span>
                      {/if}
                      {#if row.mergerTreatment}
                        <span class="text-xs">
                          {m.merger_treatment()}:
                          {row.mergerTreatment === 'neutral'
                            ? m.merger_neutral()
                            : m.merger_taxable()}
                        </span>
                        {#if
                          row.mergerTreatment === 'taxable' &&
                          row.newSharesValue === undefined
                        }
                          <span
                            class="text-xs text-amber-700 dark:text-amber-300"
                          >
                            {m.merger_value_missing()}
                          </span>
                        {/if}
                      {:else}
                        <span
                          class="max-w-sm text-xs text-amber-700 dark:text-amber-300"
                        >
                          {m.merger_unset_note()}
                          {#if suggestMergerTreatment(row) === 'taxable'}
                            {m.merger_suggest_taxable()}
                          {/if}
                        </span>
                        {#if suggestMergerTreatment(row) === 'taxable'}
                          <button
                            type="button"
                            onclick={() =>
                              void confirmTaxable(row.id as number)
                            }
                            class="self-start rounded border border-amber-400 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/60 dark:bg-amber-500/10 dark:text-amber-200"
                          >
                            {m.merger_confirm_taxable()}
                          </button>
                        {/if}
                      {/if}
                    </div>
                  {/if}
                </td>
                <td
                  class="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300"
                >
                  {#if row.type !== 'merger'}
                    <span class="text-slate-400">&mdash;</span>
                  {:else}
                    {formatCashProceeds(row)}
                  {/if}
                </td>
                <td class="px-3 py-2">
                  <div class="flex gap-1">
                    <button
                      onclick={() => startEdit(row)}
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
