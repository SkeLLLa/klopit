import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  LEGAL_SOURCES,
  pickLegalSources,
} from '../src/lib/components/docs/sources.js';

void describe('LEGAL_SOURCES', () => {
  void it('has unique keys and links', () => {
    const keys = LEGAL_SOURCES.map((source) => source.key);
    const hrefs = LEGAL_SOURCES.map((source) => source.href);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(new Set(hrefs).size, hrefs.length);
  });

  void it('links over https and never to dead or paywalled hosts', () => {
    for (const { key, href } of LEGAL_SOURCES) {
      const url = new URL(href);
      assert.equal(url.protocol, 'https:', key);
      assert.doesNotMatch(
        url.hostname,
        /(^|\.)(sip\.lex|interpretacje)\.pl$/,
        key,
      );
    }
  });

  void it('uses one lexlege URL style, without a trailing slash', () => {
    const lexlege = LEGAL_SOURCES.filter(({ href }) =>
      href.startsWith('https://lexlege.pb.pl/'),
    );
    assert.equal(lexlege.length, 14);
    for (const { key, href } of lexlege) {
      assert.match(href, /\/art-\d+[a-z]?$/, key);
    }
  });

  void it('links KIS 351.2024 to Eureka and leaves out KIS 726026', () => {
    const [ruling] = pickLegalSources({ keys: ['kis588488'] });
    assert.match(ruling.label, /0112-KDIL2-1\.4011\.351\.2024\.1\.JK/);
    assert.equal(
      ruling.href,
      'https://eureka.mf.gov.pl/informacje/podglad/588488',
    );
    // A non-cash contribution, not a merger.
    assert.ok(!LEGAL_SOURCES.some(({ href }) => href.includes('726026')));
  });
});

void describe('pickLegalSources', () => {
  void it('returns sources in the requested order', () => {
    const picked = pickLegalSources({ keys: ['op63', 'art9'] });
    assert.deepEqual(
      picked.map((source) => source.key),
      ['op63', 'art9'],
    );
  });
});
