import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { escapeHtml } from '../src/lib/utils/escape-html.js';

void describe('escapeHtml', () => {
  void it('makes markup in an imported symbol literal text', () => {
    assert.equal(
      escapeHtml('<img src=x onerror="alert(1)">'),
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
    );
  });

  void it('escapes ampersands once and single quotes', () => {
    assert.equal(escapeHtml("AT&T's &lt;"), 'AT&amp;T&#39;s &amp;lt;');
  });

  void it('leaves ordinary symbols alone', () => {
    assert.equal(escapeHtml('BRK.B'), 'BRK.B');
  });
});
