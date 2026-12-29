import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import {
  fetchIssuerByIsin,
  GLEIF_FETCH_TIMEOUT_MS,
  GleifError,
  type GleifErrorCode,
  isValidIsin,
} from '../src/core/gleif.js';

const TSM_ISIN = 'US8740391003';

// Shapes and values as returned by api.gleif.org on 2026-12-29, shortened.
const TSMC = {
  lei: '549300KB6NK5SBD14S87',
  entity: {
    legalName: { name: '台灣積體電路製造股份有限公司', language: 'zh' },
    otherNames: [],
    transliteratedOtherNames: [
      {
        name: 'Taiwan Semiconductor Manufacturing Company Limited',
        language: 'zh',
        type: 'PREFERRED_ASCII_TRANSLITERATED_LEGAL_NAME',
      },
    ],
    legalAddress: { country: 'TW' },
    headquartersAddress: { country: 'TW' },
    jurisdiction: 'TW',
    status: 'ACTIVE',
  },
};
const SAMSUNG = {
  lei: '9884007ER46L6N7EI764',
  entity: {
    legalName: { name: '삼성전자(주)', language: 'ko' },
    otherNames: [
      {
        name: 'SAMSUNG ELECTRONICS CO., LTD',
        language: 'en',
        type: 'ALTERNATIVE_LANGUAGE_LEGAL_NAME',
      },
    ],
    transliteratedOtherNames: [],
    legalAddress: { country: 'KR' },
    headquartersAddress: { country: 'KR' },
    jurisdiction: 'KR',
    status: 'ACTIVE',
  },
};
const BABA = {
  lei: '5493001NTNQJDH60PM02',
  entity: {
    legalName: { name: 'Alibaba Group Holding Limited', language: 'en' },
    otherNames: [],
    transliteratedOtherNames: [],
    legalAddress: { country: 'KY' },
    headquartersAddress: { country: 'HK' },
    jurisdiction: 'KY',
    status: 'ACTIVE',
  },
};
const APPLE = {
  lei: 'HWUPKR0MPOU8FGXBT394',
  entity: {
    legalName: { name: 'Apple Inc.', language: 'en' },
    otherNames: [
      {
        name: 'Apple Computer, Inc.',
        language: 'en',
        type: 'PREVIOUS_LEGAL_NAME',
      },
    ],
    transliteratedOtherNames: [],
    legalAddress: { country: 'US' },
    headquartersAddress: { country: 'US' },
    jurisdiction: 'US-CA',
    status: 'ACTIVE',
  },
};

function answer(...records: unknown[]): Response {
  return Response.json({
    data: records.map((attributes) => ({ type: 'lei-records', attributes })),
  });
}

/** TSMC with some entity fields replaced; `undefined` drops a field. */
function tsmcWith(entity: Record<string, unknown>): unknown {
  return { ...TSMC, entity: { ...TSMC.entity, ...entity } };
}

void describe('isValidIsin', () => {
  for (const isin of [TSM_ISIN, 'USN070592100', 'IE00B4L5Y983']) {
    void it(`accepts ${isin}`, () => {
      assert.equal(isValidIsin(isin), true);
    });
  }

  for (const isin of [
    'US8740391004', // wrong check digit
    'us8740391003',
    ' US8740391003',
    'US8740391003\n',
    'US874039100',
    'US87403910030',
    '128740391003',
    'US874039100A',
    '',
  ]) {
    void it(`rejects ${JSON.stringify(isin)}`, () => {
      assert.equal(isValidIsin(isin), false);
    });
  }
});

void describe('fetchIssuerByIsin', () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof mock.fn<typeof globalThis.fetch>>;

  beforeEach(() => {
    fetchMock = mock.fn<typeof globalThis.fetch>();
    globalThis.fetch = fetchMock;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    mock.restoreAll();
  });

  async function lookup(response: Response) {
    fetchMock.mock.mockImplementation(async () => response);
    return fetchIssuerByIsin({ isin: TSM_ISIN });
  }

  async function assertFails(code: GleifErrorCode) {
    await assert.rejects(fetchIssuerByIsin({ isin: TSM_ISIN }), (error) => {
      assert.ok(error instanceof GleifError);
      assert.equal(error.code, code);
      return true;
    });
    assert.equal(fetchMock.mock.callCount(), 1, 'no automatic retry');
  }

  async function nameOf(entity: Record<string, unknown>) {
    return (await lookup(answer(tsmcWith(entity))))?.name;
  }

  void it('sends only the ISIN, without credentials, referrer or headers', async () => {
    const signal = new AbortController().signal;
    const timeout = mock.method(AbortSignal, 'timeout', () => signal);

    await lookup(answer(TSMC));

    assert.equal(fetchMock.mock.callCount(), 1);
    assert.deepEqual(fetchMock.mock.calls[0].arguments, [
      'https://api.gleif.org/api/v1/lei-records?filter%5Bisin%5D=US8740391003&page%5Bsize%5D=2',
      { credentials: 'omit', referrerPolicy: 'no-referrer', signal },
    ]);
    assert.deepEqual(timeout.mock.calls[0].arguments, [GLEIF_FETCH_TIMEOUT_MS]);
    assert.equal(GLEIF_FETCH_TIMEOUT_MS, 10_000);
  });

  void it('throws for an invalid ISIN without a request', async () => {
    await assert.rejects(
      fetchIssuerByIsin({ isin: 'US8740391004' }),
      /Invalid ISIN/,
    );
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  void it('returns TSMC with its transliterated name', async () => {
    assert.deepEqual(await lookup(answer(TSMC)), {
      lei: '549300KB6NK5SBD14S87',
      name: 'Taiwan Semiconductor Manufacturing Company Limited',
      country: 'TW',
      headquartersCountry: 'TW',
      jurisdiction: 'TW',
    });
  });

  void it('returns Samsung with its English name', async () => {
    const issuer = await lookup(answer(SAMSUNG));
    assert.equal(issuer?.name, 'SAMSUNG ELECTRONICS CO., LTD');
    assert.equal(issuer.country, 'KR');
  });

  void it('returns BABA with seat KY and head office HK', async () => {
    assert.deepEqual(await lookup(answer(BABA)), {
      lei: '5493001NTNQJDH60PM02',
      name: 'Alibaba Group Holding Limited',
      country: 'KY',
      headquartersCountry: 'HK',
      jurisdiction: 'KY',
    });
  });

  void it('returns the jurisdiction as sent, with its subdivision', async () => {
    const issuer = await lookup(answer(APPLE));
    assert.equal(issuer?.jurisdiction, 'US-CA');
    assert.equal(issuer.country, 'US');
    assert.equal(issuer.name, 'Apple Inc.');
  });

  void it('ignores inactive records next to the active one', async () => {
    const inactive = {
      ...BABA,
      entity: { ...BABA.entity, status: 'INACTIVE' },
    };
    const issuer = await lookup(answer(inactive, TSMC));
    assert.equal(issuer?.lei, TSMC.lei);
  });

  void describe('not found', () => {
    const cases: [string, () => Response][] = [
      ['404', () => new Response('', { status: 404 })],
      ['an empty list', () => answer()],
      ['no active record', () => answer(tsmcWith({ status: 'INACTIVE' }))],
      ['several active records', () => answer(TSMC, BABA)],
    ];
    for (const [title, response] of cases) {
      void it(`returns undefined for ${title}`, async () => {
        assert.equal(await lookup(response()), undefined);
      });
    }
  });

  void describe('name', () => {
    void it('prefers a current English name over a previous one', async () => {
      const previous = {
        name: 'Old Name',
        language: 'en',
        type: 'PREVIOUS_LEGAL_NAME',
      };
      assert.equal(
        await nameOf({ otherNames: [previous] }),
        'Taiwan Semiconductor Manufacturing Company Limited',
      );
      assert.equal(
        await nameOf({
          otherNames: [previous, { name: 'TSMC Ltd', language: 'en' }],
        }),
        'TSMC Ltd',
      );
    });

    void it('falls back to the legal name in its own script', async () => {
      assert.equal(
        await nameOf({
          otherNames: undefined,
          transliteratedOtherNames: [null, { name: 5 }, { name: ' ' }],
        }),
        '台灣積體電路製造股份有限公司',
      );
    });

    void it('removes control and bidirectional characters', async () => {
      assert.equal(
        await nameOf({
          legalName: {
            name: ' \u202EAcme\u2066\u200F\u061C\u0000\n Hold\u200Eings\u0085\u2028Ltd\u2069 ',
          },
        }),
        'Acme Holdings Ltd',
      );
    });

    void it('caps the name at 200 characters without splitting one', async () => {
      const name = await nameOf({
        legalName: { name: `A${'𠮷'.repeat(300)}` },
      });
      assert.equal(name, `A${'𠮷'.repeat(199)}`);
    });

    // The client returns plain text; escaping is the job of the template.
    void it('returns markup unchanged as plain text', async () => {
      const markup = '<img src=x onerror="alert(1)">';
      assert.equal(await nameOf({ legalName: { name: markup } }), markup);
    });
  });

  void describe('errors', () => {
    const rejections: [string, unknown][] = [
      ['fetch rejects', new TypeError('Failed to fetch')],
      ['the request times out', new DOMException('timeout', 'TimeoutError')],
    ];
    for (const [title, cause] of rejections) {
      void it(`network: ${title}`, async () => {
        fetchMock.mock.mockImplementation(async () => {
          throw cause;
        });
        await assertFails('network');
      });
    }

    void it('network: the connection drops while the body is read', async () => {
      const body = new ReadableStream({
        start(controller) {
          controller.error(new TypeError('terminated'));
        },
      });
      fetchMock.mock.mockImplementation(async () => new Response(body));
      await assertFails('network');
    });

    void it('rate-limited: 429', async () => {
      fetchMock.mock.mockImplementation(
        async () => new Response('', { status: 429 }),
      );
      await assertFails('rate-limited');
    });

    const responses: [string, () => Response][] = [
      ['status 400', () => new Response('{}', { status: 400 })],
      ['status 500', () => new Response('', { status: 500 })],
      ['invalid JSON', () => new Response('<html>')],
      ['no object', () => Response.json(null)],
      ['no list', () => Response.json({ data: {} })],
      ['a record that is no object', () => Response.json({ data: [null] })],
      ['a record without attributes', () => Response.json({ data: [{}] })],
      ['no entity', () => answer({ lei: TSMC.lei })],
      ['no LEI', () => answer({ entity: TSMC.entity })],
      ['a bad LEI', () => answer({ ...TSMC, lei: '549300KB6NK5SBD14S8X' })],
      ['a short LEI', () => answer({ ...TSMC, lei: '549300' })],
      ['no status', () => answer(tsmcWith({ status: undefined }))],
      ['no legal name', () => answer(tsmcWith({ legalName: undefined }))],
      [
        'no visible name',
        () =>
          answer(
            tsmcWith({
              legalName: { name: '\u202E' },
              transliteratedOtherNames: [],
            }),
          ),
      ],
      ['no seat', () => answer(tsmcWith({ legalAddress: undefined }))],
      [
        'a bad seat country',
        () => answer(tsmcWith({ legalAddress: { country: 'Taiwan' } })),
      ],
      [
        'a bad head-office country',
        () => answer(tsmcWith({ headquartersAddress: { country: 'tw' } })),
      ],
      ['no jurisdiction', () => answer(tsmcWith({ jurisdiction: null }))],
      ...[
        `TW\u202E${'x'.repeat(5000)}`,
        'TW\u202E',
        'TW\n',
        'TW-TPEX',
        'Taiwan',
        'tw',
      ].map((jurisdiction): [string, () => Response] => [
        `a bad jurisdiction: ${JSON.stringify(jurisdiction.slice(0, 10))}`,
        () => answer(tsmcWith({ jurisdiction })),
      ]),
    ];
    for (const [title, response] of responses) {
      void it(`response: ${title}`, async () => {
        fetchMock.mock.mockImplementation(async () => response());
        await assertFails('response');
      });
    }
  });
});
