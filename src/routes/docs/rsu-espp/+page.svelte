<script lang="ts">
  import { ArrowRight } from '@lucide/svelte';

  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import LegalClaim from '#lib/components/docs/LegalClaim.svelte';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { pageHref } from '#lib/utils/page-href.js';

  let { data } = $props();

  const content = $derived(data.content);

  // Sources of `content.faqPairs`, by position.
  const faqKeys = [['art24', 'art22'], ['art22', 'art24'], [], []];

  $effect(() => {
    pageTitle.set(content.pageTitle);
  });
</script>

{#snippet citations(keys: string[] | undefined)}
  {#if keys?.length}
    <GroundingLinks sources={data.sources} {keys} />
  {/if}
{/snippet}

{#snippet table(content: { headers: string[]; rows: string[][] })}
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
          {#each content.headers as header (header)}
            <th class="px-4 py-3">{header}</th>
          {/each}
        </tr>
      </thead>
      <tbody
        class="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900/40"
      >
        {#each content.rows as row, rowIndex (rowIndex)}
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
      </tbody>
    </table>
  </div>
{/snippet}

<article class="space-y-8">
  <header class="space-y-3">
    <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
      {content.h1}
    </h1>
    <LegalClaim
      body={content.intro}
      sources={data.sources}
      keys={['art22', 'art23', 'art24']}
    />
    <a
      href={pageHref('/data')}
      class="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-600"
    >
      {content.cta}
      <ArrowRight size={15} />
    </a>
  </header>

  {#each data.sections as { id, body, items } (id)}
    {const section = $derived(content.sections[id])}
    <section {id} class="space-y-3 scroll-mt-20">
      <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
        {section.title}
      </h2>
      {#each section.body as paragraph, index (index)}
        <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {paragraph}
          {@render citations(body[index])}
        </p>
        {#if index === 0 && section.table}
          {@render table(section.table)}
        {/if}
      {/each}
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

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {content.relatedTitle}
    </h2>
    <div class="grid gap-3 sm:grid-cols-2">
      {#each content.relatedLinks as link (link.href)}
        <a
          href={pageHref(link.href)}
          class="rounded-lg border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-900 transition hover:border-emerald-300 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-emerald-600 dark:hover:bg-emerald-500/10"
        >
          {link.label}
        </a>
      {/each}
    </div>
  </section>

  <section class="space-y-3">
    <h2
      id="rsu-espp-sources"
      class="text-xl font-semibold text-slate-900 dark:text-slate-100"
    >
      {content.sourcesTitle}
    </h2>
    <GroundingLinks
      sources={data.sources}
      variant="list"
      labelledBy="rsu-espp-sources"
    />
  </section>

  <p class="text-xs italic text-slate-500 dark:text-slate-400">
    {content.disclaimer}
  </p>
</article>
