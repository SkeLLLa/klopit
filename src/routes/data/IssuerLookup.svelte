<!-- src/routes/data/IssuerLookup.svelte -->
<script lang="ts" module>
  /** One request at a time on the whole page, to stay below GLEIF's limit. */
  let checking = $state(false);
</script>

<script lang="ts">
  import { tick } from 'svelte';

  import {
    fetchIssuerByIsin,
    GleifError,
    type GleifErrorCode,
    type GleifIssuer,
  } from '../../core/gleif.js';
  import IssuerResult from './IssuerResult.svelte';

  import { m } from '#lib/paraglide/messages.js';
  import { acceptIssuerCountry } from '#lib/services/country-overrides.js';

  // The parent keys this component by session, symbol and ISIN, so a result
  // never outlives the ISIN it belongs to.
  let {
    sessionId,
    symbol,
    isin,
    currentCountry,
    rateFor,
    describedby,
    oncheck,
    onaccept,
  }: {
    sessionId: string;
    symbol: string;
    isin: string;
    currentCountry: string;
    rateFor: (country: string) => string | undefined;
    /** Id of the text that says what a check sends. */
    describedby: string;
    oncheck: () => void;
    /** `saved` is false when the rows changed since the check. */
    onaccept: (saved: boolean) => void;
  } = $props();

  const ERRORS: Record<GleifErrorCode, () => string> = {
    'network': m.data_issuer_error_network,
    'rate-limited': m.data_issuer_error_busy,
    'response': m.data_issuer_error_response,
  };

  let loading = $state(false);
  /** `null` = GLEIF has no company for the ISIN; undefined = not checked. */
  let issuer = $state<GleifIssuer | null>();
  let error = $state<GleifErrorCode>();
  let result = $state<HTMLElement>();

  // The only place that contacts GLEIF: call it from a click, never an effect.
  async function check() {
    if (checking) return;
    checking = true;
    loading = true;
    error = undefined;
    oncheck();
    try {
      issuer = (await fetchIssuerByIsin({ isin })) ?? null;
    } catch (e) {
      error = e instanceof GleifError ? e.code : 'response';
      return;
    } finally {
      checking = false;
      loading = false;
    }
    // The button is gone now; keep the keyboard position unless the user moved.
    await tick();
    if (document.activeElement === document.body) result?.focus();
  }

  async function accept(country: string) {
    onaccept(await acceptIssuerCountry({ sessionId, symbol, isin, country }));
  }
</script>

<div class="space-y-1 font-sans text-xs">
  {#if issuer === undefined}
    <!-- aria-disabled, because `disabled` would drop the keyboard focus -->
    <button
      type="button"
      aria-label={m.data_issuer_check_label({ symbol })}
      aria-describedby={describedby}
      aria-disabled={checking}
      onclick={check}
      class="text-blue-700 underline underline-offset-2 hover:text-blue-900 aria-disabled:cursor-default aria-disabled:opacity-60 dark:text-blue-300 dark:hover:text-blue-100"
    >
      {m.data_issuer_check()}
    </button>
  {/if}
  <div
    bind:this={result}
    role="status"
    tabindex="-1"
    class="w-48 space-y-1 text-slate-700 empty:hidden sm:w-80 dark:text-slate-200"
  >
    {#if loading}
      {m.data_issuer_checking()}
    {:else if issuer}
      {@const found = issuer}
      <IssuerResult
        issuer={found}
        {currentCountry}
        {rateFor}
        onuse={() => accept(found.country)}
      />
    {:else if issuer === null}
      {m.data_issuer_not_found()}
    {/if}
  </div>
  {#if error}
    <p role="alert" class="w-48 text-red-600 sm:w-80 dark:text-red-400">
      {ERRORS[error]()}
    </p>
  {/if}
</div>
