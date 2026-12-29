import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { htmlToMarkdown } from '../scripts/html-to-markdown.ts';

const here = dirname(fileURLToPath(import.meta.url));
const build = join(resolve(here, '..'), 'build');
const SITE = 'https://klopit.co.pl';
const SKIP = 'build output not found - run `pnpm run build` first';

const read = (path: string) => readFileSync(join(build, path), 'utf8');

// The sitemap lists exactly the indexable pages
const pageUrls = (): string[] =>
  [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

const docsUrls = (): string[] =>
  pageUrls().filter((url) =>
    /^https:\/\/klopit\.co\.pl\/(?:(?:pl|uk)\/)?docs\//.test(url),
  );

const mirrorOf = (url: string): string =>
  join(new URL(url).pathname, 'index.md');

void test('converter handles the docs subset', () => {
  const md = htmlToMarkdown(
    `<nav><a href="/x">nav</a></nav><h1 class="a">Title &amp; more</h1>
<script>alert(1)</script><p>See <a href="/docs/faq">the <strong>FAQ</strong></a> and <code>a|b</code>.</p>
<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul>
<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>
<details><summary>Q?</summary><p>Answer</p></details>
<svg><path d="M0"/></svg><a href="https://example.com/a">ext</a>`,
    `${SITE}/docs/`,
  );
  assert.equal(
    md,
    [
      '# Title & more',
      `See [the **FAQ**](${SITE}/docs/faq/) and \`a|b\`.`,
      '- one\n  - nested\n- two',
      '| A | B |\n| --- | --- |\n| 1 | 2 |',
      '### Q?',
      'Answer',
      '[ext](https://example.com/a)',
    ].join('\n\n') + '\n',
  );
});

const convert = (html: string) => htmlToMarkdown(html, `${SITE}/docs/`);

void test('a line break in a table cell does not end the row', () => {
  assert.equal(
    convert(
      '<table><tr><th>A<br>B</th><th>C</th></tr><tr><td>x<br>y</td><td>z</td></tr></table>',
    ),
    '| A B | C |\n| --- | --- |\n| x y | z |\n',
  );
});

void test('spaces inside bold and italic text still separate words', () => {
  assert.equal(
    convert(
      '<p>foo<strong> bar </strong>baz<em> qux</em>, a <b> b </b> c<i> </i>d<br>e</p>',
    ),
    'foo **bar** baz *qux*, a **b** c d  \ne\n',
  );
});

void test('header content is kept and a callout title is a label, not a heading', () => {
  assert.equal(
    convert(
      `<header><h1>Guide</h1></header><h2>Fees</h2>
<aside><div><h2>In short</h2><p>The answer.</p></div></aside>`,
    ),
    '# Guide\n\n## Fees\n\n**In short**\n\nThe answer.\n',
  );
});

void test('a summary keeps the level of its heading', () => {
  assert.equal(
    convert(
      '<details><summary><h2>Q <em>one</em>?</h2><svg/></summary><p>A</p></details><details><summary>Q two?</summary><p>B</p></details>',
    ),
    '## Q *one*?\n\nA\n\n### Q two?\n\nB\n',
  );
});

void test('card links keep title and description apart', () => {
  assert.equal(
    convert(
      `<a href="/docs/pit-38"><svg/><div><h2>PIT-38 <em>guide</em></h2><p>Who files it.</p></div></a>
<ul><li><a href="/docs/ibi"><div><h3>IBI</h3></div><p>PDF</p><p>Read</p></a></li></ul>
<a href="/data"><div><span>Import CSV</span></div><p>Upload files.</p></a>
<a href="/docs/ibi/rsu"><svg/><div><div>RSU</div><div>Import PDFs.</div></div></a>
<a href="/docs/faq"><h3>FAQ</h3></a>`,
    ),
    [
      `[PIT-38 *guide*](${SITE}/docs/pit-38/): Who files it.`,
      `- [IBI](${SITE}/docs/ibi/): PDF Read`,
      `[Import CSV](${SITE}/data/): Upload files.`,
      `[RSU](${SITE}/docs/ibi/rsu/): Import PDFs.`,
      `[FAQ](${SITE}/docs/faq/)`,
    ].join('\n\n') + '\n',
  );
});

void test('ordered list items that print their own number are not numbered twice', () => {
  assert.equal(
    convert('<ol><li><span>1. Import</span></li><li>2026 data</li></ol>'),
    '1. Import\n2. 2026 data\n',
  );
});

void test('adjacent links are separated by one space', () => {
  assert.equal(
    convert(
      '<p>Rule <span><a href="https://a.pl/1">1</a><!----><a href="https://a.pl/2">2</a> <a href="https://a.pl/3">3</a></span>, (<a href="https://a.pl/4">4</a>).</p>',
    ),
    'Rule [1](https://a.pl/1) [2](https://a.pl/2) [3](https://a.pl/3), ([4](https://a.pl/4)).\n',
  );
});

void test('llms-full.txt contains every English docs URL from the sitemap', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const full = read('llms-full.txt');
  const english = docsUrls().filter(
    (u) => !/^https:\/\/klopit\.co\.pl\/(pl|uk)\//.test(u),
  );
  assert.ok(english.length > 0);
  assert.ok(full.startsWith('# kloPIT'));
  for (const url of english) {
    assert.ok(full.includes(`Source: ${url}\n`), `missing ${url}`);
  }
  assert.ok(!full.includes(`${SITE}/pl/docs/faq/\n`), 'only English pages');
});

void test('llms-full.txt and mirrors have no leftover HTML or script content', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const files = ['llms-full.txt', ...pageUrls().map(mirrorOf)];
  for (const file of files) {
    const text = read(file);
    assert.doesNotMatch(
      text,
      /<\/?(?:div|span|script|style|svg|nav|button|a|p|ul|li|table)[\s>]/i,
      file,
    );
    assert.doesNotMatch(
      text,
      /<!--|__sveltekit|_app\/immutable|\bfunction\s*\(/,
      file,
    );
  }
});

void test('every indexable page has a markdown mirror per locale', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const urls = pageUrls();
  for (const prefix of ['', '/pl', '/uk']) {
    for (const path of ['/', '/about/', '/support/', '/docs/']) {
      const url = `${SITE}${prefix}${path}`;
      assert.ok(urls.includes(url), `${url} is not in the sitemap`);
    }
  }
  for (const url of urls) {
    const mirror = mirrorOf(url);
    assert.ok(existsSync(join(build, mirror)), `missing ${mirror}`);
    assert.ok(read(mirror).endsWith(`\n\nSource: ${url}\n`), mirror);
  }
  const mirrors = readdirSync(build, { recursive: true, encoding: 'utf8' });
  assert.equal(
    mirrors.filter((f) => /(?:^|[\\/])index\.md$/.test(f)).length,
    urls.length,
    'noindex pages and redirects have no mirror',
  );
});

void test('every mirror has one H1 and no empty section', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  for (const url of pageUrls()) {
    const mirror = mirrorOf(url);
    // The converter separates blocks with a blank line
    const blocks = read(mirror).trimEnd().split('\n\n');
    assert.equal(blocks.pop(), `Source: ${url}`, mirror);
    const levels = blocks.map((b) => /^(#{1,6}) /.exec(b)?.[1].length ?? 0);
    assert.equal(levels.filter((l) => l === 1).length, 1, `${mirror}: H1`);
    for (const [i, level] of levels.entries()) {
      if (level === 0) continue;
      const next = levels.at(i + 1);
      // A heading may be followed by text or by a deeper heading only
      if (i + 1 < levels.length && (next === 0 || (next ?? 0) > level))
        continue;
      assert.fail(`${mirror}: empty section "${blocks[i]}"`);
    }
  }
});

void test('llms-full.txt has the answers and no pages outside the docs', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const full = read('llms-full.txt');
  assert.ok(full.includes('The safe limit of the credit is 15%'));
  assert.ok(full.includes('not the trade date'));
  for (const path of ['/', '/about/', '/support/']) {
    assert.ok(!full.includes(`Source: ${SITE}${path}\n`), path);
  }
});

void test('markdown links are absolute', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const links = [...read('llms-full.txt').matchAll(/\]\(([^)\s]+)\)/g)].map(
    (m) => m[1],
  );
  assert.ok(links.length > 0);
  for (const link of links) {
    assert.match(link, /^(https?:\/\/|mailto:)/, link);
  }
});

void test('markdown and text outputs stay out of the sitemap', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const xml = read('sitemap.xml');
  assert.doesNotMatch(xml, /\.md<|\.txt<|llms-full/);
  assert.ok(readdirSync(build).includes('llms-full.txt'));
});
