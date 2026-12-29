<script lang="ts">
  import { ArrowRight, ExternalLink } from '@lucide/svelte';
  import { onMount } from 'svelte';

  import { docsSources } from '#lib/components/docs/grounding.js';
  import GroundingLinks from '#lib/components/docs/GroundingLinks.svelte';
  import LegalClaim from '#lib/components/docs/LegalClaim.svelte';
  import { m } from '#lib/paraglide/messages.js';
  import { pageTitle } from '#lib/state/page-title.svelte.js';
  import { getFilingYear } from '#lib/utils/filing-year.js';
  import { pageHref } from '#lib/utils/page-href.js';

  pageTitle.set(m.page_pit38());

  // Prerendered with the build date, so recompute in the browser. Hydration keeps
  // the prerendered {@html} as is; the new object makes {#key} render it again.
  let filing = $state.raw(getFilingYear({ today: new Date() }));
  onMount(() => {
    filing = getFilingYear({ today: new Date() });
  });

  const linkClass =
    'font-semibold text-emerald-600 underline-offset-2 hover:underline dark:text-emerald-400';

  function linkify(msg: string, href: string): string {
    return msg.replace('<a>', `<a href="${href}" class="${linkClass}">`);
  }

  const steps: {
    msg: string;
    href: string;
    cite?: string[];
    guide?: { href: string; label: string };
  }[] = [
    { msg: m.page_pit38_sec5_step1(), href: pageHref('/data') },
    {
      msg: m.page_pit38_sec5_step2(),
      href: pageHref('/rates'),
      cite: ['art11a'],
      guide: {
        href: '/docs/trade-vs-settlement-date',
        label: m.nav_docs_trade_settlement(),
      },
    },
    {
      msg: m.page_pit38_sec5_step3(),
      href: pageHref('/prior-losses'),
      cite: ['art9'],
    },
    { msg: m.page_pit38_sec5_step4(), href: pageHref('/dashboard') },
    { msg: m.page_pit38_sec5_step5(), href: pageHref('/tax-form') },
  ];

  const editions = [
    { year: '2025–2026', edition: 'PIT-38(18)', older: false },
    { year: '2024', edition: 'PIT-38(17)', older: true },
    { year: '2022–2023', edition: 'PIT-38(16)', older: true },
    { year: '2021', edition: 'PIT-38(15)', older: true },
  ];

  const externalLinks = [
    {
      href: 'https://podatki-arch.mf.gov.pl/formularze-do-druku-pit/',
      title: m.page_pit38_sec6_link1_title(),
      desc: m.page_pit38_sec6_link1_desc(),
    },
    {
      href: 'https://podatki.gov.pl/e-deklaracje-zloz-deklaracje-podatkowa-online',
      title: m.page_pit38_sec6_link2_title(),
      desc: m.page_pit38_sec6_link2_desc(),
    },
    {
      href: 'https://www.gov.pl/web/finanse/pit-38',
      title: m.page_pit38_sec6_link3_title(),
      desc: m.page_pit38_sec6_link3_desc(),
    },
  ];

  const sources = docsSources({
    keys: [
      'mfPit38Editions',
      'mfPit38Guide',
      'art30b',
      'art30a',
      'art9',
      'op63',
      'art45',
      'op12',
      'art11a',
      'art45c',
      'mfForms',
      'mfBrochure2026',
      'mfLosses',
      'kis715021',
      'art23',
      'kis716620',
      'art30h',
      'kis702679',
      'op81',
      'du2026-1098',
    ],
  });
</script>

{#snippet citations(keys: string[])}
  <GroundingLinks {sources} {keys} />
{/snippet}

{#snippet guideLink(href: string, label: string)}
  <a href={pageHref(href)} class={linkClass}>{label}</a>
{/snippet}

<article class="space-y-8">
  <header class="space-y-3">
    <h1 class="text-3xl font-bold text-slate-900 dark:text-slate-100">
      {m.page_pit38_h1()}
    </h1>
    <LegalClaim
      body={m.page_pit38_intro()}
      {sources}
      keys={['art30b', 'art30a', 'art45']}
    />
  </header>

  <section id="co-to-jest" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pit38_sec1_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {@html m.page_pit38_sec1_body()}
      {@render citations(['mfPit38Editions', 'art30b', 'art30a'])}
    </p>
  </section>

  <section id="kto-sklada" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pit38_sec2_title()}
    </h2>
    <ul
      class="list-disc space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
    >
      <li>{m.page_pit38_sec2_b1()}</li>
      <li>{m.page_pit38_sec2_b2()}</li>
      <li>{m.page_pit38_sec2_b3()}</li>
      <li>{m.page_pit38_sec2_b4()}{@render citations(['art9'])}</li>
    </ul>
  </section>

  <section id="terminy" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pit38_sec3_title({ year: String(filing.year) })}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {#key filing}
        {@html m.page_pit38_sec3_body({
          year: String(filing.year),
          deadline: filing.deadline,
        })}
      {/key}
      {@render citations(['art45', 'op12'])}
    </p>
  </section>

  <section id="sekcje" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pit38_sec4_title()}
    </h2>
    <ul
      class="list-disc space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
    >
      <li>{@html m.page_pit38_sec4_c()}{@render citations(['art30b'])}</li>
      <li>
        {@html m.page_pit38_sec4_d()}{@render citations(['art30b', 'art9'])}
      </li>
      <li>
        {@html m.page_pit38_sec4_g()}
        {@render guideLink('/docs/dividends/us-15-or-19', m.nav_docs_div_usa())}
        {@render citations(['art30a'])}
      </li>
      <li>{@html m.page_pit38_sec4_j()}{@render citations(['art45c'])}</li>
      <li>
        {@html m.page_pit38_sec4_pitzg()}
        {@render guideLink('/docs/pit-zg', m.nav_docs_pitzg())}
      </li>
    </ul>
  </section>

  <section id="instrukcja" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pit38_sec5_title()}
    </h2>
    <ol
      class="list-decimal space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
    >
      {#each steps as step, i (i)}
        <li>
          {@html linkify(step.msg, step.href)}
          {#if step.guide}
            {@render guideLink(step.guide.href, step.guide.label)}
          {/if}
          {#if step.cite}{@render citations(step.cite)}{/if}
        </li>
      {/each}
    </ol>
  </section>

  <section id="straty" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.docs_legal_loss_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_loss_intro()}
      {@render citations(['art9'])}
    </p>
    <ul
      class="list-disc space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
    >
      <li>{m.docs_legal_loss_half()}</li>
      <li>{m.docs_legal_loss_one_off()}{@render citations(['kis715021'])}</li>
    </ul>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_loss_remainder()}
      {@render citations(['mfLosses'])}
    </p>
  </section>

  <section id="koszty" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.docs_legal_costs_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_costs_intro()}
      {@render citations(['kis716620'])}
    </p>
    <ul
      class="list-disc space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
    >
      <li>
        {m.docs_legal_costs_account()}{@render citations(['mfBrochure2026'])}
      </li>
      <li>{m.docs_legal_costs_data()}{@render citations(['kis716620'])}</li>
      <li>
        {m.docs_legal_costs_interest()}{@render citations([
          'art23',
          'mfBrochure2026',
        ])}
      </li>
      <li>{m.docs_legal_costs_refused()}{@render citations(['kis716620'])}</li>
    </ul>
  </section>

  <section id="zdarzenia" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.docs_legal_events_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      <a
        href={`${pageHref('/docs/ibkr')}#events`}
        class="font-semibold text-emerald-600 underline-offset-2 hover:underline dark:text-emerald-400"
      >
        {m.docs_legal_events_link()}
      </a>
    </p>
  </section>

  <section id="danina" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.docs_legal_levy_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_levy_body()}
      {@render citations(['art30h', 'kis702679'])}
    </p>
  </section>

  <section id="korekta" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.docs_legal_correction_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_correction_body()}
      {@render citations(['op81'])}
    </p>
  </section>

  <section id="oki" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.docs_legal_oki_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_oki_body()}
      {@render citations(['du2026-1098'])}
    </p>
  </section>

  <section id="wersje" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.docs_legal_editions_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_editions_body()}
      {@render citations(['mfPit38Editions'])}
    </p>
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
            <th class="px-4 py-3">{m.docs_legal_editions_col_year()}</th>
            <th class="px-4 py-3">{m.docs_legal_editions_col_edition()}</th>
            <th class="px-4 py-3">{m.docs_legal_editions_col_numbers()}</th>
          </tr>
        </thead>
        <tbody
          class="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-900/40"
        >
          {#each editions as row (row.edition)}
            <tr>
              <td
                class="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100"
              >
                {row.year}
              </td>
              <td class="px-4 py-3 text-slate-700 dark:text-slate-300">
                {row.edition}
              </td>
              <td class="px-4 py-3 text-slate-700 dark:text-slate-300">
                {row.older
                  ? m.docs_legal_editions_older()
                  : m.docs_legal_editions_current()}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {m.docs_legal_editions_worksheet()}
    </p>
  </section>

  <section id="druk" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pit38_sec6_title()}
    </h2>
    <p class="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {@html m.page_pit38_sec6_intro()}
      {@render citations(['mfPit38Editions', 'mfForms'])}
    </p>
    <div class="grid gap-3 sm:grid-cols-2">
      {#each externalLinks as link (link.href)}
        <a
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          class="group flex gap-3 rounded-lg border border-slate-200 bg-white p-4 transition hover:border-emerald-300 hover:bg-emerald-50/50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-emerald-600 dark:hover:bg-emerald-500/10"
        >
          <ExternalLink
            size={18}
            class="mt-0.5 shrink-0 text-slate-400 transition-colors group-hover:text-emerald-500 dark:text-slate-500"
          />
          <div>
            <span
              class="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {link.title}
            </span>
            <span
              class="mt-1 block text-xs leading-relaxed text-slate-500 dark:text-slate-400"
            >
              {link.desc}
            </span>
          </div>
        </a>
      {/each}
    </div>
  </section>

  <section
    id="online"
    class="space-y-3 scroll-mt-20 rounded-xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-500/25 dark:bg-emerald-500/10"
  >
    <h2 class="text-xl font-semibold text-emerald-900 dark:text-emerald-200">
      {m.page_pit38_sec7_title()}
    </h2>
    <p
      class="text-sm leading-relaxed text-emerald-900/80 dark:text-emerald-200/80"
    >
      {m.page_pit38_sec7_body()}
    </p>
    <a
      href={pageHref('/data')}
      class="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
    >
      {m.page_pit38_sec7_cta()}
      <ArrowRight size={12} />
    </a>
  </section>

  <section id="podstawa-prawna" class="space-y-3 scroll-mt-20">
    <h2 class="text-xl font-semibold text-slate-900 dark:text-slate-100">
      {m.page_pit38_sec8_title()}
    </h2>
    <ul
      class="list-disc space-y-2 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
    >
      <li>{m.page_pit38_sec8_item1()}</li>
      <li>{m.page_pit38_sec8_item2()}</li>
      <li>{m.page_pit38_sec8_item3()}</li>
      <li>{m.page_pit38_sec8_item4()}</li>
    </ul>
    <GroundingLinks {sources} variant="list" labelledBy="podstawa-prawna" />
  </section>
</article>
