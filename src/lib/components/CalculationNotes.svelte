<script lang="ts">
  import { AlertCircle, ArrowRight, Info, RefreshCw } from '@lucide/svelte';

  import type {
    BoundarySales,
    CalculationNotice,
    CalculationNoticeDetail,
    TradeDateBasis,
  } from '../../core/types.js';

  import { db, type SessionRecord, type TaxSummaryRecord } from '#lib/db.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import {
    assignBoundarySales,
    resolveCalculationOptions,
    updateSession,
  } from '#lib/services/session.js';
  import {
    parseNumberInput,
    type NumberInput,
  } from '#lib/utils/dividend-input.js';
  import { getFilingYear } from '#lib/utils/filing-year.js';
  import { formatDate } from '#lib/utils/format-date.js';
  import { formatPlnValue } from '#lib/utils/format-pln.js';
  import { useLiveQuery } from '#lib/utils/live-query.svelte.js';
  import {
    DOCS,
    NOTICE_CONTENT,
    type DocsPage,
  } from '#lib/utils/tax-form-status.js';

  let {
    session,
    summary,
    onrecalculate,
  }: {
    session: SessionRecord;
    summary: TaxSummaryRecord;
    /** Recalculates the session; the page shows its errors. */
    onrecalculate: () => Promise<void>;
  } = $props();

  const years = $derived({
    previousYear: String(session.year - 1),
    year: String(session.year),
    nextYear: String(session.year + 1),
  });

  // A code stored by a newer version has no text here.
  const known = $derived(
    (summary.notices ?? []).filter(
      (notice) => NOTICE_CONTENT[notice.code] !== undefined,
    ),
  );
  const drafts = $derived(
    known.filter((notice) => notice.severity === 'draft'),
  );
  const infos = $derived(known.filter((notice) => notice.severity === 'info'));

  let saving = $state(false);
  let error = $state('');

  type Changes = Parameters<typeof updateSession>[0]['changes'];

  function save(changes: Changes) {
    return applyAndRecalculate(() =>
      updateSession({
        id: session.id,
        changes: { ...changes, dataUpdatedAt: new Date() },
      }),
    );
  }

  async function applyAndRecalculate(change: () => Promise<void>) {
    saving = true;
    error = '';
    try {
      await change();
      await onrecalculate();
    } catch (e) {
      error = m.tax_error_calculation({
        error: e instanceof Error ? e.message : String(e),
      });
    } finally {
      saving = false;
    }
  }

  // --- Options used for the stored result ---
  const BASIS_LABELS: Record<TradeDateBasis, () => string> = {
    'settlement': m.calc_basis_settlement,
    'trade': m.calc_basis_trade,
    'settlement-rate-only': m.calc_basis_rate_only,
  };

  interface OptionRow {
    label: string;
    value: string;
    /** Differs from what a new session starts with. */
    custom: boolean;
    docs: DocsPage;
  }

  const options: OptionRow[] = $derived.by(() => {
    const used = summary.options;
    if (!used) return [];
    return [
      {
        label: m.calc_basis_label(),
        value: BASIS_LABELS[used.tradeDateBasis](),
        custom: used.tradeDateBasis !== 'settlement',
        docs: DOCS.tradeDates,
      },
      {
        label: m.calc_credit_label(),
        value:
          used.dividendCreditCap === 'treaty'
            ? m.calc_credit_treaty()
            : m.calc_credit_domestic(),
        custom: used.dividendCreditCap !== 'treaty',
        docs: DOCS.dividends,
      },
      {
        label: m.calc_borrow_label(),
        value:
          used.shortBorrowFees === 'deduct'
            ? m.calc_borrow_deduct()
            : m.calc_borrow_exclude(),
        custom: used.shortBorrowFees !== 'deduct',
        docs: DOCS.shortSales,
      },
      {
        label: m.calc_adr_label(),
        value: used.reduceAdrFeesFromDividends
          ? m.calc_adr_on()
          : m.calc_adr_off(),
        custom: used.reduceAdrFeesFromDividends,
        docs: DOCS.dividends,
      },
    ];
  });

  // --- Notice about the new rules, set by the v18 upgrade ---
  const current = $derived(resolveCalculationOptions({ session }));
  const borrowFeeCount = useLiveQuery(
    () =>
      db.transactionFees
        .where('sessionId')
        .equals(session.id)
        // The description the IBKR parser gives to these rows.
        .filter((fee) => fee.description === 'Borrow Fee')
        .count(),
    { deps: () => session.id },
  );
  const offerSettlement = $derived(
    current.tradeDateBasis !== 'settlement' &&
      session.year >= getFilingYear({ today: new Date() }).year,
  );
  const offerBorrowFees = $derived(
    current.shortBorrowFees === 'exclude' && (borrowFeeCount.current ?? 0) > 0,
  );

  async function dismissRules() {
    await updateSession({
      id: session.id,
      changes: { rulesNoticePending: false },
    });
  }

  // --- Sales around the turn of the year ---
  const previousSessions = useLiveQuery(
    () =>
      db.sessions
        .where('year')
        .equals(session.year - 1)
        .toArray(),
    { deps: () => session.year },
  );
  const previousUsesTradeDate = $derived(
    (previousSessions.current ?? []).some(
      (previous) =>
        previous.status === 'calculated' &&
        resolveCalculationOptions({ session: previous }).tradeDateBasis !==
          'settlement',
    ),
  );
  let changingAnswer = $state(false);

  function answerBoundary(boundarySales: BoundarySales) {
    changingAnswer = false;
    void save({ boundarySales });
  }

  /** For a contradiction: also makes the session for the year before agree. */
  function assignYearEnd(answer: BoundarySales) {
    void applyAndRecalculate(() =>
      assignBoundarySales({ sessionId: session.id, answer }),
    );
  }

  // --- Refunded foreign tax ---
  let refundInput: NumberInput = $state('');
  let refundError = $state('');

  function submitRefund(event: SubmitEvent) {
    event.preventDefault();
    const amount = parseNumberInput(refundInput);
    if (amount === undefined || !Number.isFinite(amount) || amount < 0) {
      refundError = m.calc_refund_invalid();
      return;
    }
    refundError = '';
    void save({ refundCreditClaimedPln: amount });
  }

  const ROLE_LABELS: Record<
    NonNullable<CalculationNoticeDetail['role']>,
    () => string
  > = {
    'reversal': m.calc_row_reversal,
    'possible-original': m.calc_row_possible_original,
  };

  function describeRow(detail: CalculationNoticeDetail): string {
    const dates =
      detail.date && detail.taxDate
        ? `${formatDate(detail.date)} → ${formatDate(detail.taxDate)}`
        : detail.date
          ? formatDate(detail.date)
          : undefined;
    const amount =
      detail.amount === undefined
        ? undefined
        : `${formatPlnValue(detail.amount)} ${detail.currency ?? ''}`.trim();
    return [
      detail.role && ROLE_LABELS[detail.role](),
      detail.symbol ?? detail.isin,
      dates,
      detail.quantity === undefined
        ? undefined
        : `× ${String(detail.quantity)}`,
      amount,
    ]
      .filter((part) => part !== undefined)
      .join(' · ');
  }

  const buttonClass =
    'rounded border border-current px-3 py-1.5 text-xs font-medium hover:bg-white/60 disabled:opacity-60 dark:hover:bg-white/10';
  const linkClass =
    'inline-flex items-center gap-1 text-xs font-medium underline underline-offset-2';
</script>

{#snippet boundaryAnswers()}
  <div class="space-y-1.5">
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        disabled={saving}
        class={buttonClass}
        onclick={() => answerBoundary('previous-year')}
      >
        {m.calc_boundary_yes(years)}
      </button>
      <button
        type="button"
        disabled={saving}
        class={buttonClass}
        onclick={() => answerBoundary('this-year')}
      >
        {m.calc_boundary_no(years)}
      </button>
    </div>
    <p class="text-xs">{m.calc_boundary_yes_help(years)}</p>
    <p class="text-xs">{m.calc_boundary_no_help(years)}</p>
  </div>
{/snippet}

{#snippet yearEndAnswers()}
  <div class="space-y-1.5">
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        disabled={saving}
        class={buttonClass}
        onclick={() => assignYearEnd('this-year')}
      >
        {m.calc_year_end_here(years)}
      </button>
      <button
        type="button"
        disabled={saving}
        class={buttonClass}
        onclick={() => assignYearEnd('previous-year')}
      >
        {m.calc_year_end_before(years)}
      </button>
    </div>
    <p class="text-xs">{m.calc_year_end_here_help(years)}</p>
    <p class="text-xs">{m.calc_year_end_before_help(years)}</p>
    <p class="text-xs">{m.calc_year_end_recalculate(years)}</p>
  </div>
{/snippet}

{#snippet refundForm()}
  <form class="space-y-1" onsubmit={submitRefund}>
    <label for="refund-credit-claimed" class="block text-xs font-medium">
      {m.calc_refund_label()}
    </label>
    <div class="flex flex-wrap items-center gap-2">
      <input
        id="refund-credit-claimed"
        type="number"
        min="0"
        step="0.01"
        bind:value={refundInput}
        aria-invalid={refundError !== ''}
        aria-describedby={refundError ? 'refund-credit-error' : undefined}
        class="w-36 rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      />
      <button type="submit" disabled={saving} class={buttonClass}>
        {m.data_save()}
      </button>
    </div>
    {#if refundError}
      <p
        id="refund-credit-error"
        role="alert"
        class="text-xs text-red-700 dark:text-red-300"
      >
        {refundError}
      </p>
    {/if}
  </form>
{/snippet}

{#snippet noticeItem(notice: CalculationNotice)}
  {@const content = NOTICE_CONTENT[notice.code]}
  <li class="space-y-1.5">
    <p class="font-medium">
      {content.title(years)}
      {#if notice.count > 0}
        <span class="font-normal tabular-nums">({notice.count})</span>
      {/if}
    </p>
    <p>{content.text(years)}</p>
    {#if content.action}
      <p class="font-medium">{content.action(years)}</p>
    {/if}

    {#if notice.code === 'boundary-sales-undecided'}
      {#if previousUsesTradeDate}<p>{m.calc_boundary_suggested(years)}</p>{/if}
      {@render boundaryAnswers()}
    {:else if
      session.boundarySales &&
      (notice.code === 'boundary-sales-counted' ||
        notice.code === 'boundary-sales-excluded')
    }
      {#if changingAnswer}
        {@render boundaryAnswers()}
      {:else}
        <button
          type="button"
          class={buttonClass}
          onclick={() => (changingAnswer = true)}
        >
          {m.calc_boundary_change()}
        </button>
      {/if}
    {:else if
      notice.code === 'basis-switch-gap' ||
      notice.code === 'boundary-sales-doubled'
    }
      {@render yearEndAnswers()}
    {:else if notice.code === 'refund-add-back-assumed'}
      {@render refundForm()}
    {/if}

    {#if notice.details && notice.details.length > 0}
      <details class="text-xs">
        <summary class="cursor-pointer font-medium">{m.calc_rows()}</summary>
        <ul
          class="mt-1 max-h-48 list-disc space-y-0.5 overflow-y-auto pl-5 tabular-nums"
        >
          {#each notice.details as detail, i (i)}
            <li>{describeRow(detail)}</li>
          {/each}
        </ul>
      </details>
    {:else if notice.symbols && notice.symbols.length > 0}
      <p class="text-xs">{notice.symbols.join(', ')}</p>
    {/if}

    <p class="flex flex-wrap gap-x-4 gap-y-1">
      {#if content.fix}
        <a href={localizeHref(content.fix)} class={linkClass}>
          {m.tax_go_to_data()} <ArrowRight size={12} aria-hidden="true" />
        </a>
      {/if}
      <a href={localizeHref(content.docs.path)} class={linkClass}>
        {content.docs.label()}
      </a>
    </p>
  </li>
{/snippet}

<div class="space-y-4">
  {#if error}
    <p role="alert" class="text-sm text-red-600 dark:text-red-400">{error}</p>
  {/if}

  {#if session.rulesNoticePending}
    <section
      aria-labelledby="calc-rules-title"
      class="space-y-2 rounded border border-blue-300 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-500/50 dark:bg-blue-500/10 dark:text-blue-100"
    >
      <h3 id="calc-rules-title" class="flex items-center gap-2 font-semibold">
        <RefreshCw size={16} class="shrink-0" aria-hidden="true" />
        {m.calc_rules_title()}
      </h3>
      <p>{m.calc_rules_body()}</p>
      {#if offerSettlement}
        <p>
          {current.tradeDateBasis === 'settlement-rate-only'
            ? m.calc_rules_basis_rate_only()
            : m.calc_rules_basis()}
          <a
            href={localizeHref(DOCS.tradeDates.path)}
            class="underline underline-offset-2"
          >
            {DOCS.tradeDates.label()}
          </a>
        </p>
      {/if}
      {#if offerBorrowFees}<p>{m.calc_rules_borrow()}</p>{/if}
      <div class="flex flex-wrap gap-2">
        {#if offerSettlement}
          <button
            type="button"
            disabled={saving}
            class={buttonClass}
            onclick={() =>
              void save({
                tradeDateBasis: 'settlement',
                rulesNoticePending: offerBorrowFees,
              })
            }
          >
            {m.calc_rules_switch()}
          </button>
        {/if}
        {#if offerBorrowFees}
          <button
            type="button"
            disabled={saving}
            class={buttonClass}
            onclick={() =>
              void save({
                shortBorrowFees: 'deduct',
                rulesNoticePending: offerSettlement,
              })
            }
          >
            {m.calc_rules_deduct()}
          </button>
        {/if}
        <button
          type="button"
          disabled={saving}
          class={buttonClass}
          onclick={() => void dismissRules()}
        >
          {offerSettlement || offerBorrowFees
            ? m.calc_rules_keep()
            : m.calc_dismiss()}
        </button>
      </div>
    </section>
  {/if}

  {#if drafts.length > 0}
    <section
      aria-labelledby="calc-draft-title"
      class="space-y-3 rounded border border-red-400 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-500/60 dark:bg-red-500/10 dark:text-red-100"
    >
      <h3 id="calc-draft-title" class="flex items-center gap-2 font-semibold">
        <AlertCircle size={16} class="shrink-0" aria-hidden="true" />
        {m.calc_draft_title()}
      </h3>
      <ul class="space-y-4">
        {#each drafts as notice, i (i)}
          {@render noticeItem(notice)}
        {/each}
      </ul>
    </section>
  {/if}

  {#if infos.length > 0}
    <section
      aria-labelledby="calc-info-title"
      class="space-y-3 rounded border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
    >
      <h3
        id="calc-info-title"
        class="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100"
      >
        <Info size={16} class="shrink-0" aria-hidden="true" />
        {m.calc_info_title()}
      </h3>
      <ul class="space-y-4">
        {#each infos as notice, i (i)}
          {@render noticeItem(notice)}
        {/each}
      </ul>
    </section>
  {/if}

  {#if session.refundCreditClaimedPln !== undefined}
    <p class="text-xs text-slate-600 dark:text-slate-400">
      {m.calc_refund_limited({
        amount: formatPlnValue(session.refundCreditClaimedPln),
      })}
      <button
        type="button"
        disabled={saving}
        class="font-medium underline underline-offset-2"
        onclick={() => void save({ refundCreditClaimedPln: undefined })}
      >
        {m.calc_refund_clear()}
      </button>
    </p>
  {/if}

  {#if options.length > 0}
    <section
      aria-labelledby="calc-options-title"
      class="rounded border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-700 dark:bg-slate-800"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3
          id="calc-options-title"
          class="font-semibold text-slate-800 dark:text-slate-200"
        >
          {m.calc_options_title()}
        </h3>
        <a
          href={localizeHref('/settings')}
          class="font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          {m.calc_options_change()}
        </a>
      </div>
      <dl class="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {#each options as option (option.label)}
          <div>
            <dt>
              <a
                href={localizeHref(option.docs.path)}
                class="text-slate-600 underline decoration-dotted underline-offset-2 dark:text-slate-400"
              >
                {option.label}
              </a>
            </dt>
            <dd
              class={
                option.custom
                  ? 'font-semibold text-amber-800 dark:text-amber-300'
                  : 'text-slate-900 dark:text-slate-100'
              }
            >
              {option.value}
              {#if option.custom}
                <span class="font-normal">({m.calc_options_custom()})</span>
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
    </section>
  {/if}
</div>
