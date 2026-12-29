import { localizeHref } from '#lib/paraglide/runtime.js';

/**
 * Localized link to a page of this site, with the trailing slash the static
 * host serves (it answers slashless page URLs with a redirect). Everything that
 * is not a root-relative page path is returned unchanged: external URLs, bare
 * `#hash` links and static files, which have no localized copies.
 */
export function pageHref(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path;
  const pathname = path.replace(/[?#].*$/s, '');
  if (/\.[a-z0-9]+$/i.test(pathname)) return path;
  const suffix = path.slice(pathname.length);
  return localizeHref(
    `${pathname.endsWith('/') ? pathname : `${pathname}/`}${suffix}`,
  );
}
