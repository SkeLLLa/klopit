<!-- src/routes/data/IssuerLookup.svelte -->
<script lang="ts">
  import { tick } from 'svelte';

  import type { GleifErrorCode } from '../../core/gleif.js';
  import IssuerResult from './IssuerResult.svelte';

  import { m } from '#lib/paraglide/messages.js';
  import {
    issuerLookups,
    type IssuerLookupState,
  } from '#lib/state/issuer-lookups.svelte.js';

  let {
    lookup,
    symbol,
    currentCountry,
    rateFor,
    describedby,
    onsaved,
  }: {
    lookup: IssuerLookupState;
    symbol: string;
    currentCountry: string;
    rateFor: (country: string) => string | undefined;
    /** Id of the text that says what a check sends. */
    describedby: string;
    onsaved: () => void;
  } = $props();

  const ERRORS: Record<GleifErrorCode, () => string> = {
    'network': m.data_issuer_error_network,
    'rate-limited': m.data_issuer_error_busy,
    'response': m.data_issuer_error_response,
  };

  let result = $state<HTMLElement>();

  async function check() {
    await lookup.check();
    if (lookup.issuer === undefined) return;
    // The button is gone now; keep the keyboard position unless the user moved.
    await tick();
    if (document.activeElement === document.body) result?.focus();
  }

  async function accept(country: string) {
    if (await lookup.accept(country)) onsaved();
  }
</script>

<div class="space-y-1 font-sans text-xs">
  {#if lookup.issuer === undefined}
    <!-- aria-disabled, because `disabled` would drop the keyboard focus -->
    <button
      type="button"
      aria-label={m.data_issuer_check_label({ symbol })}
      aria-describedby={describedby}
      aria-disabled={issuerLookups.busy}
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
    {#if lookup.loading}
      {m.data_issuer_checking()}
    {:else if lookup.issuer}
      {const found = $derived(lookup.issuer)}
      <IssuerResult
        issuer={found}
        {currentCountry}
        {rateFor}
        onuse={() => accept(found.country)}
      />
    {:else if lookup.issuer === null}
      {m.data_issuer_not_found()}
    {/if}
  </div>
  {#if lookup.error}
    <p role="alert" class="w-48 text-red-600 sm:w-80 dark:text-red-400">
      {ERRORS[lookup.error]()}
    </p>
  {/if}
</div>
