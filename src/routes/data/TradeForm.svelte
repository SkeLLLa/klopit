<script lang="ts">
  import { Calendar } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import SveltyPicker from 'svelty-picker';

  import type { Trade } from '../../core/types.js';
  import AccountField from './AccountField.svelte';

  import { m } from '#lib/paraglide/messages.js';
  import { fromDateInput, fromDatetimeLocal } from '#lib/utils/date-input.js';
  import {
    parseNumberInput,
    type NumberInput,
  } from '#lib/utils/dividend-input.js';
  import {
    formatDatetime,
    parseDatetime,
    datetimePlaceholder,
  } from '#lib/utils/format-date.js';

  const PICKER_FORMAT = 'yyyy-mm-dd hh:ii';
  const pad = (n: number) => String(n).padStart(2, '0');

  function dateToPickerValue(d: Date): string {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function pickerValueToDate(s: string): Date | null {
    return fromDatetimeLocal(s.replace(' ', 'T'));
  }

  let {
    initial,
    defaultYear,
    accounts = [],
    onsave,
    oncancel,
  }: {
    initial?: Partial<Trade> | undefined;
    defaultYear?: number | undefined;
    /** Distinct accounts in the session; the field shows when there are several. */
    accounts?: string[] | undefined;
    onsave: (trade: Trade) => void;
    oncancel: () => void;
  } = $props();

  type TradeField =
    | 'symbol'
    | 'datetime'
    | 'settlementDate'
    | 'quantity'
    | 'price'
    | 'currency'
    | 'foreignTax';

  // Parent wraps this form in `{#key editingId}`, so `initial` is always a
  // fresh snapshot at construction time — intentionally non-reactive here.
  const seed = untrack(() => initial);
  let symbol = $state(seed?.symbol ?? '');
  let isin = $state(seed?.isin ?? '');
  let datetimeText = $state(
    seed?.datetime ? formatDatetime(seed.datetime) : '',
  );
  let parsedDatetime: Date | null = $state(seed?.datetime ?? null);
  let pickerValue = $state(
    seed?.datetime ? dateToPickerValue(seed.datetime) : '',
  );
  let type: 'buy' | 'sell' = $state(seed?.type ?? 'buy');
  let quantity: NumberInput = $state(seed?.quantity?.toString() ?? '');
  let price: NumberInput = $state(seed?.price?.toString() ?? '');
  let proceeds: NumberInput = $state(seed?.proceeds?.toString() ?? '');
  let proceedsManuallyEdited = $state(false);
  let lastAutoSource = $state(
    `${seed?.quantity?.toString() ?? ''}|${seed?.price?.toString() ?? ''}`,
  );
  let commission: NumberInput = $state(seed?.commission?.toString() ?? '0');
  let commissionCurrency = $state(seed?.commissionCurrency ?? '');
  let currency = $state(seed?.currency ?? 'USD');
  let accountChoice: string | undefined = $state(seed?.account);
  // The session's only account is preselected until the user picks another.
  const account = $derived(
    accountChoice ?? (accounts.length === 1 ? accounts[0] : undefined),
  );
  let settlementDate = $state(
    seed?.settlementDate
      ? dateToPickerValue(seed.settlementDate).slice(0, 10)
      : '',
  );
  let foreignTax: NumberInput = $state(seed?.foreignTax?.toString() ?? '');
  let foreignTaxDate = $state(
    seed?.foreignTaxDate
      ? dateToPickerValue(seed.foreignTaxDate).slice(0, 10)
      : '',
  );
  let errors: Partial<Record<TradeField, string>> = $state({});

  // Anchor the picker view to the session year when no date is set yet.
  // This only seeds svelty-picker's internal value; the text input stays
  // empty until the user actually confirms a date via onChange.
  $effect(() => {
    if (!pickerValue && !parsedDatetime && defaultYear) {
      pickerValue = `${defaultYear}-01-01 00:00`;
    }
  });

  function computedProceeds(): number | null {
    const auto =
      (parseNumberInput(quantity) ?? NaN) * (parseNumberInput(price) ?? NaN);
    return Number.isFinite(auto) ? auto : null;
  }

  function formatAutoProceeds(value: number): string {
    const normalized = Math.round((value + Number.EPSILON) * 100) / 100;
    return normalized.toFixed(2);
  }

  $effect(() => {
    const source = `${quantity}|${price}`;
    const auto = computedProceeds();
    const qtyOrPriceChanged = source !== lastAutoSource;

    if (qtyOrPriceChanged && !proceedsManuallyEdited && auto !== null) {
      proceeds = formatAutoProceeds(auto);
    }

    if (qtyOrPriceChanged) {
      lastAutoSource = source;
    }
  });

  function handleProceedsInput() {
    const auto = computedProceeds();
    const entered = parseNumberInput(proceeds);
    if (entered === undefined) {
      proceedsManuallyEdited = false;
      if (auto !== null) {
        proceeds = formatAutoProceeds(auto);
      }
      return;
    }
    proceedsManuallyEdited =
      auto === null || entered !== Number(formatAutoProceeds(auto));
  }

  function handleDatetimeInput() {
    parsedDatetime = parseDatetime(datetimeText);
    pickerValue = parsedDatetime ? dateToPickerValue(parsedDatetime) : '';
  }

  // Fires only when user commits a date in svelty-picker.
  function handlePickerChange(value: string | string[] | null) {
    if (typeof value !== 'string') return;
    const d = pickerValueToDate(value);
    if (!d) return;
    parsedDatetime = d;
    datetimeText = formatDatetime(d);
  }

  function validate(): boolean {
    const e: Partial<Record<TradeField, string>> = {};
    if (!symbol.trim()) e.symbol = m.data_validation_required();
    if (!datetimeText.trim()) {
      e.datetime = m.data_validation_required();
    } else if (!parsedDatetime) {
      e.datetime = datetimePlaceholder();
    }
    if (settlementDate && parsedDatetime) {
      const settled = fromDateInput(settlementDate);
      const tradeDay = fromDateInput(
        dateToPickerValue(parsedDatetime).slice(0, 10),
      );
      if (!settled) e.settlementDate = m.tradeinput_date_invalid();
      else if (tradeDay && settled < tradeDay) {
        e.settlementDate = m.tradeinput_settlement_before_trade();
      }
    }
    const qty = parseNumberInput(quantity) ?? NaN;
    if (isNaN(qty) || qty <= 0)
      e.quantity = m.data_validation_must_be_positive();
    const p = parseNumberInput(price) ?? NaN;
    if (isNaN(p) || p < 0) e.price = m.data_validation_must_be_non_negative();
    if (!currency.trim()) e.currency = m.data_validation_required();
    if (type === 'sell') {
      const ft = parseNumberInput(foreignTax) ?? 0;
      if (isNaN(ft) || ft < 0)
        e.foreignTax = m.data_validation_must_be_non_negative();
    }
    errors = e;
    return Object.keys(e).length === 0;
  }

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!validate()) return;

    const qty = parseNumberInput(quantity) ?? 0;
    const p = parseNumberInput(price) ?? 0;
    const proc = parseNumberInput(proceeds) ?? qty * p;
    const comm = parseNumberInput(commission) ?? 0;
    const ft = type === 'sell' ? (parseNumberInput(foreignTax) ?? 0) : 0;

    onsave({
      symbol: symbol.trim().toUpperCase(),
      isin: isin.trim() || undefined,
      currency: currency.trim().toUpperCase(),
      datetime: parsedDatetime as Date,
      quantity: qty,
      price: p,
      proceeds: proc,
      commission: comm,
      commissionCurrency: (
        commissionCurrency.trim() || currency.trim()
      ).toUpperCase(),
      type,
      account,
      // Always present: `undefined` clears a stored value on edit.
      settlementDate: fromDateInput(settlementDate) ?? undefined,
      foreignTax: ft > 0 ? ft : undefined,
      foreignTaxDate:
        ft > 0 ? (fromDateInput(foreignTaxDate) ?? undefined) : undefined,
    });
  }
</script>

<form
  onsubmit={handleSubmit}
  class="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50"
>
  <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
    <div>
      <label
        for="trade-symbol"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_symbol()}
      </label>
      <input
        id="trade-symbol"
        type="text"
        bind:value={symbol}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
      {#if errors.symbol}
        <span class="text-xs text-red-500">{errors.symbol}</span>
      {/if}
    </div>
    <div>
      <label
        for="trade-isin"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_isin()}
      </label>
      <input
        id="trade-isin"
        type="text"
        bind:value={isin}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
    </div>
    <div>
      <label
        for="trade-datetime"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_datetime()}
      </label>
      <div class="flex gap-1">
        <input
          id="trade-datetime"
          type="text"
          bind:value={datetimeText}
          oninput={handleDatetimeInput}
          placeholder={datetimePlaceholder()}
          class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
        />
        <SveltyPicker
          bind:value={pickerValue}
          onChange={handlePickerChange}
          format={PICKER_FORMAT}
          mode="datetime"
          inputClasses="sdt-hidden-input"
        >
          <button
            type="button"
            class="flex h-full shrink-0 items-center justify-center rounded border border-slate-300 px-2 py-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-400 dark:hover:bg-slate-700"
            title={m.data_datetime()}
          >
            <Calendar size={16} />
          </button>
        </SveltyPicker>
      </div>
      {#if errors.datetime}
        <span class="text-xs text-red-500">{errors.datetime}</span>
      {/if}
    </div>
    <div>
      <label
        for="trade-settlement-date"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.tradeinput_settlement_date()}
      </label>
      <input
        id="trade-settlement-date"
        type="date"
        bind:value={settlementDate}
        aria-describedby="trade-settlement-help"
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
      {#if errors.settlementDate}
        <span class="text-xs text-red-500">{errors.settlementDate}</span>
      {/if}
    </div>
    <div>
      <label
        for="trade-type"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_type()}
      </label>
      <select
        id="trade-type"
        bind:value={type}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      >
        <option value="buy">{m.data_type_buy()}</option>
        <option value="sell">{m.data_type_sell()}</option>
      </select>
    </div>
    <div>
      <label
        for="trade-quantity"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_quantity()}
      </label>
      <input
        id="trade-quantity"
        type="number"
        step="any"
        min="0"
        bind:value={quantity}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
      {#if errors.quantity}
        <span class="text-xs text-red-500">{errors.quantity}</span>
      {/if}
    </div>
    <div>
      <label
        for="trade-price"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_price()}
      </label>
      <input
        id="trade-price"
        type="number"
        step="any"
        min="0"
        bind:value={price}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
      {#if errors.price}
        <span class="text-xs text-red-500">{errors.price}</span>
      {/if}
    </div>
    <div>
      <label
        for="trade-proceeds"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_proceeds()}
      </label>
      <input
        id="trade-proceeds"
        type="number"
        step="any"
        bind:value={proceeds}
        oninput={handleProceedsInput}
        placeholder="auto"
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
    </div>
    <div>
      <label
        for="trade-currency"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_currency()}
      </label>
      <input
        id="trade-currency"
        type="text"
        bind:value={currency}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
      {#if errors.currency}
        <span class="text-xs text-red-500">{errors.currency}</span>
      {/if}
    </div>
    <div>
      <label
        for="trade-commission"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_commission()}
      </label>
      <input
        id="trade-commission"
        type="number"
        step="any"
        bind:value={commission}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
    </div>
    <div>
      <label
        for="trade-comm-currency"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_commission_currency()}
      </label>
      <input
        id="trade-comm-currency"
        type="text"
        bind:value={commissionCurrency}
        placeholder={currency}
        class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
    </div>
    <div>
      <label
        for="trade-account"
        class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
      >
        {m.data_account()}
      </label>
      <AccountField
        id="trade-account"
        {accounts}
        value={account}
        onchange={(v) => (accountChoice = v)}
      />
    </div>
    {#if type === 'sell'}
      <div>
        <label
          for="trade-foreign-tax"
          class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
        >
          {m.data_foreign_tax()}
        </label>
        <input
          id="trade-foreign-tax"
          type="number"
          step="any"
          min="0"
          bind:value={foreignTax}
          class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
        />
        {#if errors.foreignTax}
          <span class="text-xs text-red-500">{errors.foreignTax}</span>
        {/if}
      </div>
      <div>
        <label
          for="trade-foreign-tax-date"
          class="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
        >
          {m.data_foreign_tax_date()}
        </label>
        <input
          id="trade-foreign-tax-date"
          type="date"
          bind:value={foreignTaxDate}
          class="w-full rounded border border-slate-300 px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
        />
      </div>
    {/if}
  </div>
  <p
    id="trade-settlement-help"
    class="text-xs text-slate-500 dark:text-slate-400"
  >
    {m.tradeinput_settlement_help()}
  </p>
  {#if type === 'sell'}
    <div class="space-y-1 text-xs text-slate-500 dark:text-slate-400">
      <p>{m.data_foreign_tax_help_treaty()}</p>
      <p>{m.data_foreign_tax_help_reclaim()}</p>
      <p>{m.data_foreign_tax_help_israel()}</p>
    </div>
  {/if}
  <div class="flex justify-end gap-2">
    <button
      type="button"
      onclick={oncancel}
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

<style>
  /*
   * Visually hide svelty-picker's built-in text input but keep a bounding box
   * that matches the trigger button — floating-ui anchors the popup to this
   * input (see svelty-picker/dist/utils/actions.js), so display:none would
   * place the popup at the origin.
   */
  :global(.sdt-hidden-input) {
    position: absolute !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }

  /* Dark-theme tokens for svelty-picker popup. Light theme uses defaults. */
  :global(.dark .sdt-calendar-wrap) {
    --sdt-bg-main: #1e293b; /* slate-800 */
    --sdt-color: #e2e8f0; /* slate-200 */
    --sdt-header-color: #e2e8f0;
    --sdt-table-data-bg-hover: #334155; /* slate-700 */
    --sdt-header-btn-bg-hover: #334155;
    --sdt-bg-selected: #2563eb; /* blue-600 */
    --sdt-color-selected: #ffffff;
    --sdt-table-today-indicator: #64748b; /* slate-500 */
    --sdt-shadow-color: rgba(0, 0, 0, 0.6);
    --sdt-radius: 6px;
    /* Time/clock view tokens */
    --sdt-clock-bg: #0f172a; /* slate-900 */
    --sdt-clock-color: #e2e8f0;
    --sdt-clock-color-hover: #ffffff;
    --sdt-clock-time-bg: transparent;
    --sdt-clock-time-bg-hover: #334155;
    border: 1px solid #334155;
  }
</style>
