import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const buildDir = resolve(here, '..', 'build');

const SKIP_REASON = 'build/ not found — run `pnpm build` first';
const MAX_DESCRIPTION_LENGTH = 158;

type Node = Record<string, unknown>;

interface Page {
  path: string;
  html: string;
}

function collectPages(dir: string, acc: Page[] = []): Page[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collectPages(full, acc);
    else if (name === 'index.html') {
      const path = relative(buildDir, full).replaceAll('\\', '/');
      acc.push({ path, html: readFileSync(full, 'utf8') });
    }
  }
  return acc;
}

function decode(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

/** Text without markup, for both page HTML and answers that contain HTML. */
function plainText(html: string): string {
  return decode(
    html
      .replaceAll(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replaceAll(/<!--[\s\S]*?-->/g, '')
      .replaceAll(/<[^>]+>/g, ' '),
  )
    .replaceAll(/\s+/g, ' ')
    .trim();
}

/** Every object in the page's JSON-LD that has an `@type`, at any depth. */
function jsonLdNodes(html: string): Node[] {
  const nodes: Node[] = [];
  const visit = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    if (!Array.isArray(value) && '@type' in value) nodes.push(value);
    Object.values(value).forEach(visit);
  };
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  for (const match of html.matchAll(re)) visit(JSON.parse(match[1]));
  return nodes;
}

void test('every FAQPage question and answer is visible on its page', (t) => {
  if (!existsSync(buildDir)) {
    t.skip(SKIP_REASON);
    return;
  }

  const failures: string[] = [];
  const pagesWithFaq: string[] = [];
  for (const { path, html } of collectPages(buildDir)) {
    const nodes = jsonLdNodes(html);
    if (!nodes.some((node) => node['@type'] === 'FAQPage')) continue;
    pagesWithFaq.push(path);

    const main = /<main\b[\s\S]*<\/main>/i.exec(html)?.[0] ?? '';
    const visible = plainText(main);
    const questions = nodes.filter((node) => node['@type'] === 'Question');
    if (questions.length === 0) failures.push(`${path}: FAQPage is empty`);
    for (const question of questions) {
      const answer = question['acceptedAnswer'] as Node | undefined;
      for (const value of [question['name'], answer?.['text']]) {
        const text = typeof value === 'string' ? plainText(value) : '';
        if (text === '' || !visible.includes(text)) {
          failures.push(`${path}: not visible: "${text.slice(0, 80)}"`);
        }
      }
    }
  }

  assert.deepEqual(failures, []);
  for (const prefix of ['', 'pl/', 'uk/']) {
    for (const route of [
      'docs/faq',
      'docs/dividends/us-15-or-19',
      'docs/trade-vs-settlement-date',
    ]) {
      const path = `${prefix}${route}/index.html`;
      assert.ok(pagesWithFaq.includes(path), `${path} has no FAQPage`);
    }
  }
});

void test('no page has HowTo or ItemList structured data', (t) => {
  if (!existsSync(buildDir)) {
    t.skip(SKIP_REASON);
    return;
  }

  const failures = collectPages(buildDir).flatMap(({ path, html }) =>
    jsonLdNodes(html)
      .map((node) => node['@type'])
      .filter((type) => type === 'HowTo' || type === 'ItemList')
      .map((type) => `${path}: ${type}`),
  );
  assert.deepEqual(failures, []);
});

void test('every meta description fits 158 characters', (t) => {
  if (!existsSync(buildDir)) {
    t.skip(SKIP_REASON);
    return;
  }

  const failures: string[] = [];
  let checked = 0;
  for (const { path, html } of collectPages(buildDir)) {
    const tag = /<meta\s[^>]*name="description"[^>]*>/i.exec(html)?.[0];
    const content = /content="([^"]*)"/i.exec(tag ?? '')?.[1];
    if (content === undefined) continue;
    checked++;
    const { length } = decode(content);
    if (length > MAX_DESCRIPTION_LENGTH) {
      failures.push(`${path}: ${String(length)} characters`);
    }
  }
  assert.ok(checked > 0, 'no meta descriptions found in build/');
  assert.deepEqual(failures, []);
});
