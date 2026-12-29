<script lang="ts">
  import { page } from '$app/state';
  import { ChevronRight } from '@lucide/svelte';

  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { pageHref } from '#lib/utils/page-href.js';

  const BASE_URL = 'https://klopit.co.pl';

  const routes: Record<string, { label: () => string; linkable: boolean }> = {
    '/': { label: () => m.nav_home(), linkable: true },
    '/data': { label: () => m.nav_data(), linkable: true },
    '/dashboard': { label: () => m.nav_dashboard(), linkable: true },
    '/rates': { label: () => m.nav_rates(), linkable: true },
    '/prior-losses': { label: () => m.nav_prior_losses(), linkable: true },
    '/tax-form': { label: () => m.nav_tax_form(), linkable: true },
    '/settings': { label: () => m.nav_settings(), linkable: true },
    '/support': { label: () => m.nav_support(), linkable: true },
    '/about': { label: () => m.nav_about(), linkable: true },
    '/docs': { label: () => m.nav_docs(), linkable: true },
    '/docs/pit-38': { label: () => m.nav_docs_pit38(), linkable: true },
    '/docs/pit-zg': { label: () => m.nav_docs_pitzg(), linkable: true },
    '/docs/brokers': { label: () => m.nav_docs_brokers(), linkable: true },
    '/docs/trade-vs-settlement-date': {
      label: () => m.nav_docs_trade_settlement(),
      linkable: true,
    },
    '/docs/dividends/us-15-or-19': {
      label: () => m.nav_docs_div_usa(),
      linkable: true,
    },
    '/docs/faq': { label: () => m.nav_faq(), linkable: true },
    '/docs/ibkr': { label: () => m.nav_docs_ib(), linkable: true },
    '/docs/ibkr/w8ben': {
      label: () => m.nav_docs_ibkr_w8ben(),
      linkable: true,
    },
    '/docs/ibi': { label: () => m.nav_docs_ibi(), linkable: true },
    '/docs/ibi/espp': { label: () => m.nav_docs_ibi_espp(), linkable: true },
    '/docs/ibi/rsu': { label: () => m.nav_docs_ibi_rsu(), linkable: true },
    '/docs/schwab': { label: () => m.nav_docs_schwab(), linkable: true },
    '/docs/revolut': { label: () => m.nav_docs_revolut(), linkable: true },
    '/docs/alternatives': {
      label: () => m.nav_docs_alternatives(),
      linkable: true,
    },
  };

  interface Crumb {
    label: string;
    href: string;
    linkable: boolean;
  }

  const crumbs: Crumb[] = $derived.by(() => {
    const rawPath = page.url.pathname;
    const localizedHome = localizeHref('/');
    const stripped =
      localizedHome !== '/' && rawPath.startsWith(localizedHome)
        ? rawPath.slice(localizedHome.length) || '/'
        : rawPath;

    if (stripped === '/') return [];

    const segments = stripped.split('/').filter(Boolean);
    const result: Crumb[] = [
      { label: m.nav_home(), href: '/', linkable: true },
    ];

    for (let i = 0; i < segments.length; i++) {
      const path = '/' + segments.slice(0, i + 1).join('/');
      const route = routes[path];
      if (route) {
        result.push({
          label: route.label(),
          href: path,
          linkable: route.linkable,
        });
      }
    }

    return result.length > 1 ? result : [];
  });

  const jsonLd = $derived.by(() => {
    if (crumbs.length === 0) return '';
    const items = crumbs.map((crumb, i) => ({
      '@type': 'ListItem',
      'position': i + 1,
      'name': crumb.label,
      'item': `${BASE_URL}${pageHref(crumb.href)}`,
    }));
    return `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      'itemListElement': items,
    })}${'</'}script>`;
  });
</script>

<svelte:head>
  {@html jsonLd}
</svelte:head>

{#if crumbs.length > 0}
  <nav aria-label="Breadcrumb" class="mb-4">
    <ol
      class="flex flex-wrap items-center gap-1 text-xs text-slate-500 dark:text-slate-400"
    >
      {#each crumbs as crumb, i (crumb.href)}
        {#if i > 0}
          <li aria-hidden="true" class="flex items-center">
            <ChevronRight size={12} />
          </li>
        {/if}
        <li>
          {#if i === crumbs.length - 1}
            <span
              class="font-medium text-slate-700 dark:text-slate-200"
              aria-current="page"
            >
              {crumb.label}
            </span>
          {:else if crumb.linkable}
            <a
              href={pageHref(crumb.href)}
              class="hover:text-emerald-600 dark:hover:text-emerald-400"
            >
              {crumb.label}
            </a>
          {:else}
            <span>{crumb.label}</span>
          {/if}
        </li>
      {/each}
    </ol>
  </nav>
{/if}
