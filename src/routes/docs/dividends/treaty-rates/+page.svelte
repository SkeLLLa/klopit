<script lang="ts">
  import type { Snippet } from 'svelte';

  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import LegalClaim from '#lib/components/docs/LegalClaim.svelte';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { pageHref } from '#lib/utils/page-href.js';

  let { data } = $props();

  const content = $derived(data.content);

  // Sources of `content.faqPairs`, by position.
  const faqKeys = [[], ['art30a', 'pitzgForm'], ['art11a']];

  $effect(() => {
    pageTitle.set(content.pageTitle);
  });
</script>

{#snippet citations(keys: string[] | undefined)}
  {#if keys?.length}
    <GroundingLinks sources={data.sources} {keys} />
  {/if}
{/snippet}

{#snippet table(headers: string[], body: Snippet)}
  <div
    class="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700"
  >
    <table
      class="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-700"
    >
      <thead
        class="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400"
      >
        <tr>
          {#each headers as header (header)}
            <th class="px-4 py-3">{header}</th>
          {/each}
        </tr>
      </thead>
      <tbody
        class="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900/40"
      >
        {@render body()}
      </tbody>
    </table>
  </div>
{/snippet}

{#snippet rateRows()}
  {#each content.ratesTable.rows as row (row.code)}
    <tr>
      <td class="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
        {row.name} ({row.code})
      </td>
      <td class="px-4 py-3 text-slate-700 dark:text-slate-300">
        {row.limit}
        {#if row.unverified}
          <span
            class="ml-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-400/15 dark:text-amber-200"
          >
            {row.unverified}
          </span>
        {/if}
      </td>
      <td class="px-4 py-3 text-slate-700 dark:text-slate-300">
        {row.checked}
      </td>
    </tr>
  {/each}
{/snippet}

{#snippet exampleRows()}
  {#each content.exampleTable.rows as row (row[0])}
    <tr>
      {#each row as cell, index (index)}
        <td
          class={
            index === 0
              ? 'px-4 py-3 font-semibold text-slate-900 dark:text-slate-100'
              : 'px-4 py-3 text-slate-700 dark:text-slate-300'
          }
        >
          {cell}
        </td>
      {/each}
    </tr>
  {/each}
{/snippet}

<article class="space-y-8">
  <header class="space-y-3">
    <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
      {content.h1}
    </h1>
    <LegalClaim
      body={content.intro}
      sources={data.sources}
      keys={['art30a', 'mfTreaties']}
    />
  </header>

  {#each data.sections as { id, body, items } (id)}
    {@const section = content.sections[id]}
    <section {id} class="space-y-3 scroll-mt-20">
      <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
        {section.title}
      </h2>
      {#each section.body as paragraph, index (index)}
        <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {paragraph}
          {@render citations(body[index])}
        </p>
        {#if id === 'example' && index === 0}
          {@render table(content.exampleTable.headers, exampleRows)}
        {/if}
      {/each}
      {#if id === 'rates'}
        {@render table(content.ratesTable.headers, rateRows)}
      {/if}
      {#if section.items}
        <ul
          class="list-disc space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
        >
          {#each section.items as item, index (index)}
            <li>
              {item}
              {@render citations(items?.[index])}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/each}

  <section id="faq" class="space-y-4 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {content.faqTitle}
    </h2>
    {#each content.faqPairs as item, index (item.q)}
      <div class="space-y-1">
        <h3 class="text-base font-semibold text-slate-800 dark:text-slate-200">
          {item.q}
        </h3>
        <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {item.a}
          {@render citations(faqKeys[index])}
        </p>
      </div>
    {/each}
  </section>

  <section class="grid gap-3 sm:grid-cols-2">
    {#each content.relatedLinks as link (link.href)}
      <a
        href={pageHref(link.href)}
        class="rounded-lg border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-900 transition hover:border-emerald-300 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-emerald-600 dark:hover:bg-emerald-500/10"
      >
        {link.label}
      </a>
    {/each}
  </section>

  <section class="space-y-3">
    <h2
      id="treaty-rates-sources"
      class="text-xl font-semibold text-slate-900 dark:text-slate-100"
    >
      {content.sourcesTitle}
    </h2>
    <GroundingLinks
      sources={data.sources}
      variant="list"
      labelledBy="treaty-rates-sources"
    />
  </section>

  <p class="text-xs italic text-slate-500 dark:text-slate-400">
    {content.disclaimer}
  </p>
</article>
