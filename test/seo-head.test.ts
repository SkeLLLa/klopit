import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const buildDir = resolve(root, 'build');

type Messages = Partial<Record<string, string>>;
type Node = Record<string, unknown>;

const messagesByLocale: Partial<Record<string, Messages>> = {};
for (const locale of ['en', 'pl', 'uk']) {
  messagesByLocale[locale] = JSON.parse(
    readFileSync(resolve(root, `messages/${locale}.json`), 'utf8'),
  ) as Messages;
}

function collectHtml(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collectHtml(full, acc);
    else if (name === 'index.html') acc.push(full);
  }
  return acc;
}

function metaContent(html: string, attr: string, key: string): string[] {
  const out: string[] = [];
  const tagRe = /<meta\s[^>]*>/gi;
  for (const tag of html.match(tagRe) ?? []) {
    const keyMatch = new RegExp(`${attr}=["']${key}["']`, 'i').exec(tag);
    if (!keyMatch) continue;
    const content = /content=["']([^"']*)["']/i.exec(tag);
    if (content?.[1] !== undefined) out.push(content[1]);
  }
  return out;
}

function jsonLdNodes(html: string): Node[] {
  const nodes: Node[] = [];
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  for (const match of html.matchAll(re)) {
    const parsed = JSON.parse(match[1]) as { '@graph'?: Node[] } & Node;
    nodes.push(...(parsed['@graph'] ?? [parsed]));
  }
  return nodes;
}

function decode(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

void test('built pages share one entity graph and localized head metadata', (t) => {
  if (!existsSync(buildDir)) {
    t.skip('build/ not found — run `pnpm build` first');
    return;
  }

  const failures: string[] = [];
  let checked = 0;
  for (const file of collectHtml(buildDir)) {
    const rel = relative(buildDir, file);
    const html = readFileSync(file, 'utf8');
    if (/<meta\s+http-equiv=["']?refresh/i.test(html)) continue;
    if (
      metaContent(html, 'name', 'robots').some((v) => v.startsWith('noindex'))
    )
      continue;
    checked++;

    const lang = /<html[^>]*\slang="([a-z]+)"/i.exec(html)?.[1] ?? 'en';
    const messages = messagesByLocale[lang];
    if (!messages) {
      failures.push(`${rel}: unknown locale ${lang}`);
      continue;
    }

    const themeColors = metaContent(html, 'name', 'theme-color');
    if (themeColors.length !== 1) {
      failures.push(`${rel}: ${String(themeColors.length)} theme-color tags`);
    }

    for (const [attr, key] of [
      ['property', 'og:image:alt'],
      ['name', 'twitter:image:alt'],
    ] as const) {
      const alt = metaContent(html, attr, key).at(0);
      if (alt === undefined || decode(alt) !== messages['og_image_alt']) {
        failures.push(`${rel}: ${key} is not the ${lang} og_image_alt`);
      }
    }

    const image = `og-image${lang === 'en' ? '' : `-${lang}`}.png`;
    for (const [attr, key] of [
      ['property', 'og:image'],
      ['name', 'twitter:image'],
    ] as const) {
      const url = metaContent(html, attr, key).join();
      if (url !== `https://klopit.co.pl/${image}`) {
        failures.push(`${rel}: ${key} is ${url || 'missing'}, not ${image}`);
      }
    }

    const nodes = jsonLdNodes(html);
    for (const type of ['Organization', 'WebSite']) {
      const node = nodes.find((n) => n['@type'] === type);
      if (node?.['description'] !== messages['seo_site_description']) {
        failures.push(
          `${rel}: ${type}.description is not the ${lang} seo_site_description`,
        );
      }
    }

    const website = nodes.find((n) => n['@type'] === 'WebSite');
    if (String(website?.['inLanguage']) !== 'en,pl,uk') {
      failures.push(`${rel}: WebSite.inLanguage is not en, pl, uk`);
    }

    for (const node of nodes) {
      if (node === website || !('inLanguage' in node)) continue;
      if (node['inLanguage'] !== lang) {
        failures.push(
          `${rel}: ${String(node['@type'])}.inLanguage is not ${lang}`,
        );
      }
    }

    const isHome =
      rel === 'index.html' ||
      rel === 'pl/index.html' ||
      rel === 'uk/index.html';
    const hasWebApp = nodes.some((n) => n['@type'] === 'WebApplication');
    if (hasWebApp !== isHome) {
      failures.push(
        `${rel}: WebApplication ${hasWebApp ? 'present' : 'missing'} (home only)`,
      );
    }

    const webApp = nodes.find((n) => n['@type'] === 'WebApplication');
    for (const key of ['codeRepository', 'availableLanguage']) {
      if (webApp && key in webApp) {
        failures.push(`${rel}: ${key} is not a WebApplication property`);
      }
    }
    if (isHome && nodes.some((n) => n['@type'] === 'HowTo')) {
      failures.push(`${rel}: HowTo on the home page`);
    }

    const isDocsArticle = /^(?:(?:pl|uk)\/)?docs\/.+\/index\.html$/.test(rel);
    if (isDocsArticle) {
      const modified = metaContent(
        html,
        'property',
        'article:modified_time',
      ).at(0);
      const article = nodes.find((n) => n['@type'] === 'Article');
      const title = decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '');
      if (`${String(article?.['headline'])} | kloPIT` !== title) {
        failures.push(
          `${rel}: Article.headline is not the title without brand`,
        );
      }
      if (!article || !('inLanguage' in article)) {
        failures.push(`${rel}: Article has no inLanguage`);
      }
      if (!modified) failures.push(`${rel}: missing article:modified_time`);
      else if (article?.['dateModified'] !== modified) {
        failures.push(
          `${rel}: Article.dateModified differs from article:modified_time`,
        );
      } else if (modified > new Date().toISOString().slice(0, 10)) {
        failures.push(`${rel}: modified date ${modified} is in the future`);
      }
    }
  }

  assert.ok(checked > 0, 'no indexable pages found in build/');
  assert.deepEqual(failures, []);
});

void test('share images are 1280×640 PNGs in every language', (t) => {
  if (!existsSync(buildDir)) {
    t.skip('build/ not found — run `pnpm build` first');
    return;
  }

  for (const name of ['og-image.png', 'og-image-pl.png', 'og-image-uk.png']) {
    const png = readFileSync(join(buildDir, name));
    assert.equal(png.toString('latin1', 1, 4), 'PNG', name);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 640]);
  }
});

const canonicalOf = (html: string) =>
  /<link\s+rel="canonical"\s+href="([^"]+)"/.exec(html)?.[1];

void test('breadcrumbs end at the current page and use canonical URLs', (t) => {
  if (!existsSync(buildDir)) {
    t.skip('build/ not found — run `pnpm build` first');
    return;
  }

  const failures: string[] = [];
  const itemCounts = new Map<string, number>();
  for (const file of collectHtml(buildDir)) {
    const rel = relative(buildDir, file);
    const html = readFileSync(file, 'utf8');
    if (/<meta\s+http-equiv=["']?refresh/i.test(html)) continue;
    if (/^(?:(?:pl|uk)\/)?index\.html$/.test(rel)) continue;

    const list = jsonLdNodes(html).find((n) => n['@type'] === 'BreadcrumbList');
    const items = (list?.['itemListElement'] ?? []) as { item: string }[];
    itemCounts.set(rel, items.length);
    if (items.at(-1)?.item !== canonicalOf(html)) {
      failures.push(`${rel}: breadcrumb does not end at the page itself`);
    }

    const nav = /<nav aria-label="Breadcrumb"[\s\S]*?<\/nav>/.exec(html)?.[0];
    const links = [...(nav ?? '').matchAll(/<a\s[^>]*?href="([^"]+)"/g)].map(
      (m) => `https://klopit.co.pl${m[1]}`,
    );
    const parents = items.slice(0, -1).map((i) => i.item);
    if (links.join() !== parents.join()) {
      failures.push(
        `${rel}: breadcrumb links ${links.join()} differ from JSON-LD`,
      );
    }
  }

  assert.deepEqual(failures, []);
  for (const prefix of ['', 'pl/', 'uk/']) {
    const page = `${prefix}docs/trade-vs-settlement-date/index.html`;
    assert.equal(itemCounts.get(page), 3, page);
  }
});

void test('indexable pages link their Markdown mirror and llms.txt', (t) => {
  if (!existsSync(buildDir)) {
    t.skip('build/ not found — run `pnpm build` first');
    return;
  }

  const failures: string[] = [];
  for (const file of collectHtml(buildDir)) {
    const rel = relative(buildDir, file);
    const html = readFileSync(file, 'utf8');
    if (/<meta\s+http-equiv=["']?refresh/i.test(html)) continue;
    const indexable = !metaContent(html, 'name', 'robots').some((v) =>
      v.startsWith('noindex'),
    );
    const mirrors = [
      ...html.matchAll(
        /<link\s+rel="alternate"\s+type="text\/markdown"\s+href="([^"]+)"/g,
      ),
    ].map((m) => m[1]);
    const expected = indexable ? [`${canonicalOf(html) ?? ''}index.md`] : [];
    if (mirrors.join() !== expected.join()) {
      failures.push(`${rel}: Markdown links ${mirrors.join() || 'missing'}`);
    }
    if (
      /<link\s+rel="describedby"\s+href="\/llms\.txt"/.test(html) !== indexable
    ) {
      failures.push(`${rel}: llms.txt link is for indexable pages only`);
    }
    for (const mirror of mirrors) {
      if (!existsSync(join(buildDir, new URL(mirror).pathname))) {
        failures.push(`${rel}: ${mirror} is not built`);
      }
    }
  }
  assert.deepEqual(failures, []);
});
