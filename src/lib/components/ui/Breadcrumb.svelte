<script lang="ts">
  import { page } from '$app/state';
  import { ChevronRight } from '@lucide/svelte';

  import { navLabels } from '#lib/nav-labels.js';
  import { navigation, type NavItem } from '#lib/nav.js';
  import { m } from '#lib/paraglide/messages.js';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { pageHref } from '#lib/utils/page-href.js';

  const BASE_URL = 'https://klopit.co.pl';

  // Every page with a breadcrumb is in the navigation, under the same label.
  const labelKeys: Record<string, string> = {};
  const collect = (items: NavItem[]) => {
    for (const item of items) {
      labelKeys[item.href] = item.labelKey;
      collect(item.children ?? []);
    }
  };
  for (const section of navigation) collect(section.items);

  interface Crumb {
    label: string;
    href: string;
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
    const result: Crumb[] = [{ label: m.nav_home(), href: '/' }];

    for (let i = 0; i < segments.length; i++) {
      const path = '/' + segments.slice(0, i + 1).join('/');
      const label = navLabels[labelKeys[path]]?.();
      if (label) result.push({ label, href: path });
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
          {:else}
            <a
              href={pageHref(crumb.href)}
              class="hover:text-emerald-600 dark:hover:text-emerald-400"
            >
              {crumb.label}
            </a>
          {/if}
        </li>
      {/each}
    </ol>
  </nav>
{/if}
