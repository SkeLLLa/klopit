import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { FAQ_ITEMS } from '../src/lib/constants/faq.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const buildDir = resolve(root, 'build');
const SKIP_REASON = 'build/ not found — run `pnpm build` first';
const MAX_TITLE_LENGTH = 60;

const LOCALES = ['en', 'pl', 'uk'] as const;

const REQUIRED_KEYS = [
  'meta_title',
  'meta_description',
  'meta_keywords',
  'home_welcome',
  'home_description',
  'home_cta',
  'home_why_free_label',
  'home_why_free_desc',
  'home_why_online_label',
  'home_why_online_desc',
  'home_why_oss_label',
  'home_why_oss_desc',
  'home_why_nosignup_label',
  'home_why_nosignup_desc',
  'home_how_title',
  'home_how_step1_title',
  'home_how_step1_desc',
  'home_how_step2_title',
  'home_how_step2_desc',
  'home_how_step3_title',
  'home_how_step3_desc',
  'home_cta_primary',
  'home_trust_deadline',
  'home_faq_teaser_title',
  'home_faq_teaser_q1',
  'home_faq_teaser_q2',
  'home_faq_teaser_q3',
  'nav_docs_pit38',
  'page_docs_desc_pit38',
  'page_pit38',
  'page_pit38_h1',
  'page_pit38_intro',
  'page_pit38_meta_title',
  'page_pit38_sec1_title',
  'page_pit38_sec1_body',
  'page_pit38_sec2_title',
  'page_pit38_sec2_b1',
  'page_pit38_sec2_b2',
  'page_pit38_sec2_b3',
  'page_pit38_sec2_b4',
  'page_pit38_sec3_title',
  'page_pit38_sec3_body',
  'page_pit38_sec4_title',
  'page_pit38_sec4_c',
  'page_pit38_sec4_d',
  'page_pit38_sec4_g',
  'page_pit38_sec4_pitzg',
  'page_pit38_sec5_title',
  'page_pit38_sec5_step1',
  'page_pit38_sec5_step2',
  'page_pit38_sec5_step3',
  'page_pit38_sec5_step4',
  'page_pit38_sec5_step5',
  'page_pit38_sec6_title',
  'page_pit38_sec6_intro',
  'page_pit38_sec6_link1_title',
  'page_pit38_sec6_link1_desc',
  'page_pit38_sec6_link2_title',
  'page_pit38_sec6_link2_desc',
  'page_pit38_sec6_link3_title',
  'page_pit38_sec6_link3_desc',
  'page_pit38_sec7_title',
  'page_pit38_sec7_body',
  'page_pit38_sec7_cta',
  'page_pit38_sec8_title',
  'page_pit38_sec8_item1',
  'page_pit38_sec8_item2',
  'page_pit38_sec8_item3',
  'page_pit38_sec8_item4',
];

const PILLAR_WORDS: Record<(typeof LOCALES)[number], string[]> = {
  en: ['free', 'online', 'open-source', 'no signup'],
  pl: ['darmowy', 'online', 'open source', 'bez rejestracji'],
  uk: ['безкоштовний', 'онлайн', 'open-source', 'без реєстрації'],
};

for (const locale of LOCALES) {
  const messages = JSON.parse(
    readFileSync(resolve(root, `messages/${locale}.json`), 'utf8'),
  ) as Record<string, string>;

  void test(`${locale}: all SEO keys present`, () => {
    for (const key of REQUIRED_KEYS) {
      assert.ok(messages[key], `${locale}.json missing key: ${key}`);
    }
  });

  void test(`${locale}: home title, H1 and description carry all four pillar signals`, () => {
    const text = ['meta_title', 'home_welcome', 'meta_description']
      .map((key) => messages[key])
      .join(' ')
      .toLowerCase();
    for (const word of PILLAR_WORDS[locale]) {
      assert.ok(text.includes(word), `${locale}.json home misses "${word}"`);
    }
  });

  void test(`${locale}: messages name PIT/ZG and the calculated sections correctly`, () => {
    for (const [key, text] of Object.entries(messages)) {
      // Sections E and F (crypto) are not calculated; "noindex" is our jargon.
      assert.doesNotMatch(text, /PIT-ZG|\bC\s?[-–]\s?G\b|noindex/i, key);
    }
  });

  void test(`${locale}: ESPP cost depends on the regime`, () => {
    const tip = messages['docs_ibi_tip2'];
    assert.match(tip, /24 (?:ust\.|ч\.) 11–12b/, 'qualifying plan');
    assert.match(tip, /PIT-11.*22 (?:ust\.|ч\.) 1d/, 'taxed at purchase');
  });

  void test(`${locale}: meta_description fits 158 chars`, () => {
    const len = messages['meta_description'].length;
    assert.ok(
      len <= 158,
      `${locale}.json meta_description too long (${String(len)}): ${messages['meta_description']}`,
    );
  });
}

const NEW_KEYS = [
  'seo_site_description',
  'og_image_alt',
  'error_404_title',
  'error_404_body',
  'error_404_link_home',
  'error_404_link_docs',
  'error_404_link_faq',
  'error_generic_title',
  'docs_last_updated',
  'docs_maintained_by',
  'docs_community',
];

for (const locale of LOCALES) {
  const messages = JSON.parse(
    readFileSync(resolve(root, `messages/${locale}.json`), 'utf8'),
  ) as Record<string, string>;

  void test(`${locale}: every *_meta_description fits 158 chars`, () => {
    const keys = Object.keys(messages).filter((k) =>
      k.endsWith('_meta_description'),
    );
    assert.ok(keys.length > 10, `${locale}.json has too few meta descriptions`);
    for (const key of keys) {
      const len = (messages[key] ?? '').length;
      assert.ok(len <= 158, `${locale}.json ${key} too long (${String(len)})`);
    }
  });

  // Pages are prerendered: a year in <title> or the description goes stale.
  void test(`${locale}: PIT-38 page title and description contain no year`, () => {
    for (const key of [
      'page_pit38_meta_title',
      'page_pit38_meta_description',
    ]) {
      assert.doesNotMatch(messages[key] ?? '', /\{\w*year\w*\}|20\d\d/i, key);
    }
  });

  void test(`${locale}: head, error and byline keys present`, () => {
    for (const key of NEW_KEYS) {
      assert.ok(messages[key], `${locale}.json missing key: ${key}`);
    }
    assert.ok(
      (messages['seo_site_description'] ?? '').length <= 158,
      `${locale}.json seo_site_description too long`,
    );
  });

  void test(`${locale}: brokers section does not promise a step-by-step Schwab import`, () => {
    const desc = messages['page_docs_section_brokers_desc'] ?? '';
    const stepByStep = /step-by-step|krok po kroku|покроков/i.test(desc);
    assert.ok(
      !(stepByStep && /schwab/i.test(desc)),
      `${locale}.json page_docs_section_brokers_desc over-claims Schwab: ${desc}`,
    );
  });
}

void test(`titles of indexable pages fit ${String(MAX_TITLE_LENGTH)} characters`, (t) => {
  if (!existsSync(buildDir)) {
    t.skip(SKIP_REASON);
    return;
  }

  const failures: string[] = [];
  let checked = 0;
  for (const path of globSync('**/index.html', { cwd: buildDir })) {
    const html = readFileSync(resolve(buildDir, path), 'utf8');
    const robots = /<meta\s[^>]*name="robots"[^>]*>/i.exec(html)?.[0] ?? '';
    const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1];
    if (robots.includes('noindex') || title === undefined) continue;
    checked++;
    const { length } = title.replaceAll('&amp;', '&');
    if (length > MAX_TITLE_LENGTH) {
      failures.push(`${path}: ${String(length)} characters`);
    }
  }
  assert.ok(checked > 40, `only ${String(checked)} indexable pages found`);
  assert.deepEqual(failures, []);
});

void test('every FAQ question is a heading inside its summary', (t) => {
  if (!existsSync(buildDir)) {
    t.skip(SKIP_REASON);
    return;
  }

  for (const prefix of ['', 'pl/', 'uk/']) {
    const file = resolve(buildDir, `${prefix}docs/faq/index.html`);
    const html = readFileSync(file, 'utf8');
    const headings = html.match(/<summary\b[^>]*>(?:<!--.*?-->|\s)*<h2\b/g);
    assert.equal(headings?.length, FAQ_ITEMS.length, file);
  }
  assert.equal(FAQ_ITEMS.length, 13);
});
