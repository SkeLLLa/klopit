import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { pit38Edition } from '../src/lib/utils/pit38-edition.js';

// Imported after fake-indexeddb: `db.ts` opens the database on load.
const [{ createSession, resolveCalculationOptions }, { sessionV18Changes }] =
  await Promise.all([
    import('../src/lib/services/session.js'),
    import('../src/lib/db-migrations.js'),
  ]);

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const build = join(root, 'build');
const SITE = 'https://klopit.co.pl';
const SKIP = 'build output not found - run `pnpm run build` first';

const LEGAL_CITATIONS = [
  'art. 30b ust. 1',
  'art. 30b ust. 5a–5b',
  'art. 30b ust. 6',
  'art. 45 ust. 1 i ust. 1a pkt 1',
  'art. 30a ust. 1 pkt 3',
  'art. 30a ust. 1 pkt 4',
  'art. 30a ust. 2',
  'art. 30a ust. 9',
  'art. 17 ust. 1ab pkt 1',
  'art. 11a ust. 1–2',
  'art. 24 ust. 10',
  'art. 24 ust. 13–14',
  'art. 9 ust. 3',
];

/** Ordynacja podatkowa */
const ORDINANCE_CITATIONS = ['art. 63 § 1', 'art. 63 § 1a'];

const SKILL = '.well-known/agent-skills/klopit-tax-calculator/SKILL.md';

function readBuild(path: string): string {
  return readFileSync(join(build, path), 'utf8');
}

function urlToFile(url: string): string {
  const path = url.slice(SITE.length);
  return path.endsWith('/') ? `${path}index.html` : path;
}

function jsonLdBlocks(html: string): unknown[] {
  return [
    ...html.matchAll(
      /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
    ),
  ].map((match) => JSON.parse(match[1]) as unknown);
}

void test('robots.txt has a single wildcard group with Content-Signal', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const lines = readBuild('robots.txt')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  const agents = lines.filter((line) => /^user-agent:/i.test(line));
  assert.deepEqual(agents, ['User-agent: *']);
  assert.ok(lines.some((line) => /^content-signal:/i.test(line)));
  assert.ok(!lines.some((line) => /^disallow:/i.test(line)));
  assert.ok(lines.some((line) => /^sitemap:/i.test(line)));
});

void test('llms.txt links resolve to built files', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const links = [
    ...readBuild('llms.txt').matchAll(/\]\((https:\/\/klopit\.co\.pl[^)]*)\)/g),
  ].map((match) => match[1]);
  assert.ok(links.length > 0);
  for (const link of links) {
    assert.ok(existsSync(join(build, urlToFile(link))), `missing ${link}`);
  }
});

void test('llms.txt lists every English sitemap URL', (t) => {
  if (!existsSync(join(build, 'sitemap.xml'))) {
    t.skip(SKIP);
    return;
  }
  const llms = readBuild('llms.txt');
  const urls = [
    ...readBuild('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g),
  ].map((match) => match[1]);
  const english = urls.filter(
    (url) => !/^https:\/\/klopit\.co\.pl\/(pl|uk)\//.test(url),
  );
  assert.ok(english.length > 0);
  for (const url of english) {
    assert.ok(llms.includes(`(${url})`), `llms.txt is missing ${url}`);
  }
});

void test('llms.txt legal basis is the verified set', () => {
  const llms = readFileSync(join(root, 'static/llms.txt'), 'utf8');
  const section = llms.split('## Legal basis\n')[1]?.split('\n## ')[0];
  assert.ok(section, 'legal basis section missing');
  const cited = [...section.matchAll(/^- (art\. .+?) ustawy o PIT —/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual(cited, LEGAL_CITATIONS);
  const ordinance = [
    ...section.matchAll(/^- (art\. .+?) Ordynacji podatkowej —/gm),
  ].map((match) => match[1]);
  assert.deepEqual(ordinance, ORDINANCE_CITATIONS);
  assert.ok(!llms.includes('art. 27'));
});

void test('ai/service.json legal basis uses the verified citations', (t) => {
  if (!existsSync(join(build, 'ai/service.json'))) {
    t.skip(SKIP);
    return;
  }
  const service = JSON.parse(readBuild('ai/service.json')) as {
    legalBasis: string[];
  };
  const cited = (act: string) =>
    service.legalBasis
      .filter((entry) => entry.startsWith(`${act} `))
      .map((entry) => entry.slice(act.length + 1).split(' (')[0]);
  assert.deepEqual(cited('Ustawa o PIT'), LEGAL_CITATIONS);
  assert.deepEqual(cited('Ordynacja podatkowa'), ORDINANCE_CITATIONS);
  assert.ok(!service.legalBasis.some((entry) => entry.includes('art. 27')));
});

void test('ai/service.json lists every mapped PIT-38 edition', (t) => {
  if (!existsSync(join(build, 'ai/service.json'))) {
    t.skip(SKIP);
    return;
  }
  const service = JSON.parse(readBuild('ai/service.json')) as {
    taxForms: string[];
    taxYears: number[];
  };
  assert.deepEqual(service.taxForms, [
    'PIT-38(15)',
    'PIT-38(16)',
    'PIT-38(17)',
    'PIT-38(18)',
    'PIT/ZG',
  ]);
  assert.deepEqual(service.taxYears, [2021, 2022, 2023, 2024, 2025, 2026]);
  for (const year of service.taxYears) {
    assert.ok(service.taxForms.includes(`PIT-38(${pit38Edition({ year })})`));
  }
});

void test('ai/service.json writes Polish with diacritics', (t) => {
  if (!existsSync(join(build, 'ai/service.json'))) {
    t.skip(SKIP);
    return;
  }
  assert.doesNotMatch(
    readBuild('ai/service.json'),
    /kapitalow|zaplacon|za granica\b|odrebn|ryczalt|przychod\b|wlasnosc|papierow|wartosciow|sredni|poprzedzajac|kazdego|zaokragl|\bzl\b|\bpar\./i,
  );
});

void test('llms.txt and the agent skill state the real session defaults', async () => {
  const created = resolveCalculationOptions({
    session: await createSession({ year: 2026 }),
  });
  const upgraded = sessionV18Changes({
    session: { status: 'draft' },
    now: new Date(2026, 0, 1),
  });
  const switched = sessionV18Changes({
    session: { status: 'draft', useSettlementDateForTradeRates: true },
    now: new Date(2026, 0, 1),
  });
  const expected = [
    [
      'tradeDateBasis',
      created.tradeDateBasis,
      `\`${upgraded.tradeDateBasis}\``,
    ],
    [
      'dividendCreditCap',
      created.dividendCreditCap,
      `\`${upgraded.dividendCreditCap}\``,
    ],
    [
      'shortBorrowFees',
      created.shortBorrowFees,
      `\`${upgraded.shortBorrowFees}\``,
    ],
    [
      'reduceAdrFeesFromDividends',
      created.reduceAdrFeesFromDividends ? 'on' : 'off',
      'unchanged',
    ],
  ];
  assert.ok(!('reduceAdrFeesFromDividends' in upgraded));
  for (const file of ['llms.txt', SKILL]) {
    const text = readFileSync(join(root, 'static', file), 'utf8');
    const stated = [
      ...text.matchAll(
        /^- `(\w+)`: new sessions `([^`]+)`, older sessions (`[^`]+`|unchanged)\./gm,
      ),
    ].map((match) => match.slice(1, 4));
    assert.deepEqual(stated, expected, file);
    assert.ok(text.includes(`keeps \`${switched.tradeDateBasis}\``), file);
  }
});

void test('the agent skill and ai.txt point to the Markdown docs', (t) => {
  const skill = readFileSync(join(root, 'static', SKILL), 'utf8');
  const aiTxt = readFileSync(join(root, 'static/.well-known/ai.txt'), 'utf8');
  assert.ok(skill.includes(`${SITE}/llms-full.txt`));
  assert.ok(aiTxt.includes(`${SITE}/llms-full.txt`));
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const links = [
    ...`${skill}\n${aiTxt}`.matchAll(/https:\/\/klopit\.co\.pl[^\s`)]*/g),
  ].map((match) => match[0]);
  for (const link of links) {
    assert.ok(existsSync(join(build, urlToFile(link))), `missing ${link}`);
  }
});

void test('brokers page does not claim Schwab dividends', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  const claim = /schwab[^.,;]{0,80}(dividend|dywidend|дивіденд)/i;
  const dividends = /dividend|dywidend|дивіденд/i;
  const notImported = /not imported|nie są jeszcze importowane|не імпортуються/;
  for (const locale of ['', 'pl/', 'uk/']) {
    const html = readBuild(`${locale}docs/brokers/index.html`);
    const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)]
      .map((match) => match[0])
      .filter((row) => /schwab/i.test(row) && /CSV/.test(row));
    assert.ok(rows.length > 0, `${locale} Schwab row missing`);
    for (const row of rows) {
      const text = row.replace(/<[^>]+>/g, ' ');
      if (dividends.test(text)) {
        assert.match(text, notImported, `${locale} Schwab row`);
      }
    }
    const ld = JSON.stringify(jsonLdBlocks(html));
    assert.doesNotMatch(ld, claim, `${locale} JSON-LD`);
  }
});

void test('redirect stubs point at existing trailing-slash URLs', (t) => {
  if (!existsSync(build)) {
    t.skip(SKIP);
    return;
  }
  for (const locale of ['pl', 'uk']) {
    for (const stub of ['brokerzy', 'dywidendy/usa-15-czy-19']) {
      const html = readBuild(`${locale}/docs/${stub}/index.html`);
      const target = /http-equiv="refresh"[^>]*url=([^"]+)"/i.exec(html)?.[1];
      assert.ok(target, `${locale}/${stub} has no refresh target`);
      assert.ok(target.endsWith('/'), `${target} lacks trailing slash`);
      assert.ok(
        existsSync(join(build, target, 'index.html')),
        `${target} does not exist`,
      );
    }
  }
});
