<!-- src/routes/data/IssuerResult.svelte -->
<script lang="ts">
  import type { GleifIssuer } from '../../core/gleif.js';

  import { m } from '#lib/paraglide/messages.js';
  import { assessIssuer } from '#lib/services/country-overrides.js';

  let {
    issuer,
    currentCountry,
    rateFor,
    onuse,
  }: {
    issuer: GleifIssuer;
    /** Dividend country in use now. */
    currentCountry: string;
    /** Credit cap as text; undefined when it does not depend on the country. */
    rateFor: (country: string) => string | undefined;
    onuse: () => void;
  } = $props();

  const uid = $props.id();
  const assessment = $derived(assessIssuer({ issuer, currentCountry }));
  const rate = $derived(rateFor(issuer.country));
</script>

<!-- GLEIF sends the name and the jurisdiction: never use {@html} for them. -->
<p>
  {m.data_issuer_found({
    name: issuer.name,
    country: issuer.country,
    lei: issuer.lei,
  })}
</p>
{#if assessment === 'matches'}
  <p>{m.data_issuer_same()}</p>
{:else if assessment === 'head-office-differs'}
  <p>{m.data_issuer_mismatch({ country: issuer.headquartersCountry })}</p>
{:else if assessment === 'jurisdiction-differs'}
  <p>{m.data_issuer_mismatch_law({ jurisdiction: issuer.jurisdiction })}</p>
{:else if assessment === 'no-treaty-rate'}
  <p>{m.data_issuer_no_treaty_rate({ country: issuer.country })}</p>
{:else}
  <p id="{uid}-note">{m.data_issuer_use_note()}</p>
  <button
    type="button"
    aria-describedby="{uid}-note"
    onclick={onuse}
    class="rounded border border-blue-600 px-2 py-1 text-left font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-300 dark:hover:bg-slate-700"
  >
    {rate === undefined
      ? m.data_issuer_use_no_rate({ country: issuer.country })
      : m.data_issuer_use({ country: issuer.country, rate })}
  </button>
{/if}
