import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import { getLocale, overwriteGetLocale } from '#lib/paraglide/runtime.js';
import { pageHref } from '#lib/utils/page-href.js';

const originalGetLocale = getLocale;
after(() => {
  overwriteGetLocale(originalGetLocale);
});

// [input, English, Polish, Ukrainian]
const pages = [
  ['/', '/', '/pl/', '/uk/'],
  ['/docs/faq', '/docs/faq/', '/pl/docs/faq/', '/uk/docs/faq/'],
  ['/docs/faq/', '/docs/faq/', '/pl/docs/faq/', '/uk/docs/faq/'],
  [
    '/data#carry-in',
    '/data/#carry-in',
    '/pl/data/#carry-in',
    '/uk/data/#carry-in',
  ],
  [
    '/data/#carry-in',
    '/data/#carry-in',
    '/pl/data/#carry-in',
    '/uk/data/#carry-in',
  ],
  [
    '/data?tab=trades',
    '/data/?tab=trades',
    '/pl/data/?tab=trades',
    '/uk/data/?tab=trades',
  ],
  [
    '/data?a=1&b=2#x',
    '/data/?a=1&b=2#x',
    '/pl/data/?a=1&b=2#x',
    '/uk/data/?a=1&b=2#x',
  ],
  ['/data#a?b', '/data/#a?b', '/pl/data/#a?b', '/uk/data/#a?b'],
  [
    '/data?file=/a/b.csv',
    '/data/?file=/a/b.csv',
    '/pl/data/?file=/a/b.csv',
    '/uk/data/?file=/a/b.csv',
  ],
  [
    '/#how-it-works',
    '/#how-it-works',
    '/pl/#how-it-works',
    '/uk/#how-it-works',
  ],
  ['/?a=1', '/?a=1', '/pl/?a=1', '/uk/?a=1'],
] as const;

void test('pageHref localizes page paths and puts the slash before ? and #', () => {
  for (const [i, locale] of (['en', 'pl', 'uk'] as const).entries()) {
    overwriteGetLocale(() => locale);
    for (const row of pages) {
      assert.equal(pageHref(row[0]), row[i + 1], `${locale} ${row[0]}`);
    }
  }
});

void test('pageHref does not add a second locale prefix or slash', () => {
  overwriteGetLocale(() => 'pl');
  for (const [path] of pages) {
    assert.equal(pageHref(pageHref(path)), pageHref(path), path);
  }
});

void test('pageHref leaves files, external URLs and bare hashes unchanged', () => {
  overwriteGetLocale(() => 'pl');
  for (const href of [
    '/llms.txt',
    '/llms.txt?v=1#top',
    '/.well-known/ai.txt',
    '/docs/faq/index.md',
    'https://github.com/SkeLLLa/klopit',
    'https://klopit.co.pl/docs/faq',
    '//example.com/docs',
    'mailto:someone@example.com',
    '#faq',
    '',
  ]) {
    assert.equal(pageHref(href), href);
  }
});
