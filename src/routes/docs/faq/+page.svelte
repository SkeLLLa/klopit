<script lang="ts">
  import { ChevronDown } from '@lucide/svelte';

  import { docsSources } from '#lib/components/docs/grounding.js';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import { FAQ_ITEMS } from '#lib/constants/faq.js';
  import { faqMessages } from '#lib/faq-messages.js';
  import { m } from '#lib/paraglide/messages.js';
  import { getLocale } from '#lib/paraglide/runtime.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { pageHref } from '#lib/utils/page-href.js';

  pageTitle.set(m.nav_faq());

  const sourcesTitle = {
    en: 'Sources',
    pl: 'Źródła',
    uk: 'Джерела',
  }[getLocale()];

  const faqs = FAQ_ITEMS.map((faq) => ({
    id: faq.id,
    question: faqMessages[faq.questionKey],
    answer: faqMessages[faq.answerKey],
  }));

  const sources = docsSources({
    keys: [
      'art11a',
      'art17',
      'art24',
      'kis2-2025',
      'art30a',
      'kis709525',
      'nsa1171-22',
      'art30b',
      'op63',
      'art9',
      'art22',
      'mfBrochure2026',
      'kis716620',
      'art30h',
      'du2026-1098',
    ],
  });

  const citationKeysByFaqId: Record<string, string[]> = {
    'nbp-rates': ['art11a', 'art17', 'kis716620'],
    'fifo': ['art24', 'kis2-2025'],
    'pln-conversion': ['art11a', 'art17'],
    'withholding-tax': ['art30a', 'kis709525', 'nsa1171-22'],
    'pit38-pitzg': ['art30b', 'art30a', 'mfBrochure2026'],
    'rounding': ['op63'],
    'placeholders': ['art30h', 'du2026-1098'],
    'capital-loss': ['art9'],
    'rsu-espp-cost': ['art24', 'art22'],
  };

  const guideByFaqId: Record<string, { href: string; label: () => string }> = {
    'fifo': { href: '/docs/fifo-accounts', label: m.nav_docs_fifo_accounts },
    'withholding-tax': {
      href: '/docs/dividends/treaty-rates',
      label: m.nav_docs_treaty_rates,
    },
    'capital-loss': {
      href: '/docs/prior-year-losses',
      label: m.nav_docs_loss_deduction,
    },
    'rsu-espp-cost': { href: '/docs/rsu-espp', label: m.nav_docs_rsu_espp },
  };
</script>

{#snippet citations(keys: string[] | undefined)}
  {#if keys?.length}
    <GroundingLinks {sources} {keys} />
  {/if}
{/snippet}

<div class="space-y-6">
  <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
    {m.nav_faq()}
  </h1>

  <div class="space-y-3">
    {#each faqs as { id, question, answer } (id)}
      {const guide = $derived(guideByFaqId[id])}
      <details
        {id}
        class="group scroll-mt-20 rounded-xl border border-slate-200 bg-white shadow-sm transition-colors hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-emerald-600"
      >
        <summary
          class="group/summary flex cursor-pointer list-none items-center gap-3 rounded-xl p-4 transition-colors hover:bg-emerald-50/50 group-open:rounded-b-none dark:hover:bg-emerald-500/10 [&::-webkit-details-marker]:hidden"
        >
          <h2
            class="min-w-0 flex-1 text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            {@html question()}
          </h2>
          <ChevronDown
            size={16}
            class="shrink-0 text-slate-400 transition-[transform,color] group-open:rotate-180 group-hover/summary:text-emerald-500 dark:text-slate-500"
          />
        </summary>
        <div
          class="border-t border-slate-100 px-4 pb-4 dark:border-slate-700/50"
        >
          <p
            class="pt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300"
          >
            {@html answer()}
            {@render citations(citationKeysByFaqId[id])}
          </p>
          {#if guide}
            <a
              href={pageHref(guide.href)}
              class="mt-2 block text-sm font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              {guide.label()}
            </a>
          {/if}
        </div>
      </details>
    {/each}
  </div>

  <section class="space-y-3">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {sourcesTitle}
    </h2>
    <GroundingLinks {sources} variant="list" />
  </section>
</div>
