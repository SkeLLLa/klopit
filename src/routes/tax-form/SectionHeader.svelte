<script lang="ts">
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import {
    pickLegalSources,
    type LegalSourceKey,
  } from '#lib/components/docs/sources.js';
  import { pageHref } from '#lib/utils/page-href.js';
  import type { DocsPage } from '#lib/utils/tax-form-status.js';

  let {
    title,
    placeholder = false,
    seeTransactionsHref,
    seeTransactionsLabel,
    docs,
    sourceKeys = [],
  }: {
    title: string;
    placeholder?: boolean | undefined;
    seeTransactionsHref?: string | undefined;
    seeTransactionsLabel?: string | undefined;
    /** Docs page about this section. */
    docs?: DocsPage | undefined;
    sourceKeys?: readonly LegalSourceKey[] | undefined;
  } = $props();

  const sources = $derived(pickLegalSources({ keys: sourceKeys }));
</script>

<div
  class={[
    'mb-3 flex items-center justify-between gap-3 border-b border-slate-200 pb-2 dark:border-slate-700',
    { 'opacity-50': placeholder },
  ]}
>
  <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-200">
    {title}
  </h3>
  {#if seeTransactionsHref && seeTransactionsLabel}
    <a
      href={pageHref(seeTransactionsHref)}
      class="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
    >
      {seeTransactionsLabel}
    </a>
  {/if}
</div>
{#if docs || sources.length > 0}
  <div class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
    {#if docs}
      <a
        href={pageHref(docs.path)}
        class="text-slate-600 underline underline-offset-2 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
      >
        {docs.label()}
      </a>
    {/if}
    {#if sources.length > 0}<GroundingLinks {sources} />{/if}
  </div>
{/if}
