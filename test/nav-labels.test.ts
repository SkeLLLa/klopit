import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { navLabels } from '../src/lib/nav-labels.js';
import { type NavItem, navigation } from '../src/lib/nav.js';

void test('every navigation key has a label', () => {
  const keysOf = (item: NavItem): string[] => [
    item.labelKey,
    ...(item.children ?? []).flatMap(keysOf),
  ];
  const keys = navigation.flatMap((section) => [
    section.labelKey,
    ...section.items.flatMap(keysOf),
  ]);
  // Keys that a component names itself, e.g. `t('nav_docs_more')`.
  const named = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|svelte)$/.test(file))
    .filter((file) => !file.startsWith('lib/paraglide'))
    .flatMap((file) => [
      ...readFileSync(`src/${file}`, 'utf8').matchAll(
        /'((?:nav|section)_[a-z0-9_]+)'/g,
      ),
    ])
    .map((match) => match[1]);
  assert.ok(named.includes('nav_docs_more'));
  assert.deepEqual(
    [...new Set([...keys, ...named])].filter((key) => !(key in navLabels)),
    [],
  );
});
