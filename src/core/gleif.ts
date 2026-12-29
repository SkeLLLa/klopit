const GLEIF_LEI_RECORDS_URL = 'https://api.gleif.org/api/v1/lei-records';
const MAX_NAME_LENGTH = 200;

export const GLEIF_FETCH_TIMEOUT_MS = 10_000;

/** Issuer of a security as registered at GLEIF, the global LEI register. */
export interface GleifIssuer {
  lei: string;
  /** Untrusted text: render it escaped, never through `{@html}`. */
  name: string;
  /** Country of the registered seat (`legalAddress.country`), ISO 3166-1. */
  country: string;
  headquartersCountry: string;
  /** Legal jurisdiction: a country (`TW`) or a subdivision (`US-DE`). */
  jurisdiction: string;
}

export type GleifErrorCode = 'network' | 'rate-limited' | 'response';

export class GleifError extends Error {
  readonly code: GleifErrorCode;

  constructor(args: {
    code: GleifErrorCode;
    message: string;
    cause?: unknown;
  }) {
    super(args.message, { cause: args.cause });
    this.name = 'GleifError';
    this.code = args.code;
  }
}

/** Checks the format and the check digit (ISO 6166: Luhn, letters as 10–35). */
export function isValidIsin(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return false;
  const digits = Array.from(isin, (char) => parseInt(char, 36)).join('');
  const sum = Array.from(digits, Number)
    .toReversed()
    .reduce((total, digit, index) => {
      const value = index % 2 === 1 ? digit * 2 : digit;
      return total + (value > 9 ? value - 9 : value);
    }, 0);
  return sum % 10 === 0;
}

function unexpected(detail: string): GleifError {
  return new GleifError({
    code: 'response',
    message: `Unexpected GLEIF answer: ${detail}`,
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectField(
  parent: Record<string, unknown>,
  key: string,
): Record<string, unknown> {
  const value = parent[key];
  if (!isObject(value)) throw unexpected(`${key} is not an object`);
  return value;
}

function stringField(parent: Record<string, unknown>, key: string): string {
  const value = parent[key];
  if (typeof value !== 'string' || value === '') {
    throw unexpected(`${key} is missing`);
  }
  return value;
}

function countryField(parent: Record<string, unknown>, key: string): string {
  const country = stringField(objectField(parent, key), 'country');
  if (!/^[A-Z]{2}$/.test(country)) throw unexpected(`${key} has no country`);
  return country;
}

/**
 * The name stands in a sentence that leads to a tax decision, so characters
 * that could reorder or hide the text around it are removed.
 */
function cleanName(name: string): string {
  const visible = name
    .replace(/\p{Bidi_Control}/gu, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim();
  return Array.from(visible).slice(0, MAX_NAME_LENGTH).join('').trimEnd();
}

/** Alternative names are optional in a record; malformed ones are skipped. */
function firstName(args: {
  names: unknown;
  accept?: (entry: Record<string, unknown>) => boolean;
}): string | undefined {
  if (!Array.isArray(args.names)) return undefined;
  for (const entry of args.names as unknown[]) {
    if (!isObject(entry) || typeof entry['name'] !== 'string') continue;
    if (args.accept && !args.accept(entry)) continue;
    const name = cleanName(entry['name']);
    if (name) return name;
  }
  return undefined;
}

/** The legal name when it has a Latin letter, else an English or Latin form. */
function issuerName(entity: Record<string, unknown>): string {
  const legalName = cleanName(
    stringField(objectField(entity, 'legalName'), 'name'),
  );
  if (/\p{Script=Latin}/u.test(legalName)) return legalName;
  const name =
    firstName({
      names: entity['otherNames'],
      accept: (entry) =>
        entry['language'] === 'en' && entry['type'] !== 'PREVIOUS_LEGAL_NAME',
    }) ??
    firstName({ names: entity['transliteratedOtherNames'] }) ??
    legalName;
  if (!name) throw unexpected('legalName is empty');
  return name;
}

function parseIssuer(body: unknown): GleifIssuer | undefined {
  if (!isObject(body) || !Array.isArray(body['data'])) {
    throw unexpected('data is not a list');
  }
  const active = (body['data'] as unknown[])
    .map((record) => {
      if (!isObject(record)) throw unexpected('a record is not an object');
      const attributes = objectField(record, 'attributes');
      return { attributes, entity: objectField(attributes, 'entity') };
    })
    .filter(({ entity }) => stringField(entity, 'status') === 'ACTIVE');
  // Several active issuers for one ISIN: there is no basis to pick one.
  if (active.length !== 1) return undefined;

  const [{ attributes, entity }] = active;
  const lei = stringField(attributes, 'lei');
  if (!/^[A-Z0-9]{18}[0-9]{2}$/.test(lei)) throw unexpected('invalid lei');
  // Shown in a sentence like the name, so nothing but an ISO 3166 code passes.
  const jurisdiction = stringField(entity, 'jurisdiction');
  if (!/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(jurisdiction)) {
    throw unexpected('invalid jurisdiction');
  }
  return {
    lei,
    name: issuerName(entity),
    country: countryField(entity, 'legalAddress'),
    headquartersCountry: countryField(entity, 'headquartersAddress'),
    jurisdiction,
  };
}

/**
 * Looks up the issuer of a security at GLEIF. This sends the ISIN to a third
 * party, so call it only from an explicit user action.
 *
 * @returns `undefined` when GLEIF has no single active issuer for the ISIN.
 * @throws {GleifError} When the request or the answer fails.
 */
export async function fetchIssuerByIsin(args: {
  isin: string;
}): Promise<GleifIssuer | undefined> {
  if (!isValidIsin(args.isin)) throw new Error(`Invalid ISIN: ${args.isin}`);

  const query = new URLSearchParams({
    'filter[isin]': args.isin,
    'page[size]': '2',
  });
  let text: string;
  try {
    const response = await fetch(
      `${GLEIF_LEI_RECORDS_URL}?${query.toString()}`,
      {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(GLEIF_FETCH_TIMEOUT_MS),
      },
    );
    if (response.status === 404) return undefined;
    if (response.status === 429) {
      throw new GleifError({
        code: 'rate-limited',
        message: 'GLEIF is limiting requests',
      });
    }
    if (!response.ok) throw unexpected(`HTTP ${String(response.status)}`);
    // The timeout also covers the body, so reading it can fail like the fetch.
    text = await response.text();
  } catch (cause) {
    if (cause instanceof GleifError) throw cause;
    throw new GleifError({
      code: 'network',
      message: `GLEIF request failed: ${String(cause)}`,
      cause,
    });
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch (cause) {
    throw new GleifError({
      code: 'response',
      message: 'GLEIF answer is not valid JSON',
      cause,
    });
  }
  return parseIssuer(body);
}
