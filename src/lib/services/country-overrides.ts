import { type GleifIssuer, isValidIsin } from '../../core/gleif.js';
import { isinToCountry } from '../../core/tax/country.js';
import {
  type AdrCountrySource,
  buildSymbolCountryMaps,
  type OverrideScope,
  type SymbolCountrySource,
} from '../../core/tax/symbol-country.js';
import { TREATY_DIVIDEND_RATE_MAP } from '../../core/tax/treaty-rates.js';
import type { PaymentKind, RawWithholdingTax } from '../../core/types.js';
import { db, type SymbolCountryOverrideRecord } from '../db.js';

/**
 * Replace the symbol's country override (one per symbol). An empty country only
 * deletes the existing override.
 */
export async function setSymbolCountryOverride(args: {
  sessionId: string;
  symbol: string;
  country: string;
  scope: OverrideScope;
}): Promise<void> {
  const country = args.country.trim().toUpperCase();
  await db.symbolCountryOverrides
    .where({ sessionId: args.sessionId, symbol: args.symbol })
    .delete();
  if (country.length > 0) {
    await db.symbolCountryOverrides.add({
      sessionId: args.sessionId,
      symbol: args.symbol,
      country,
      scope: args.scope,
    });
  }
}

/**
 * Symbols whose issuer may be looked up at GLEIF, with the ISIN to send. A US
 * ISIN can belong to a depositary receipt of a foreign company, and only the
 * company's country limits the credit (art. 30a ust. 2 and 9 updof). Left out:
 *
 * - Symbols with an override of any scope: there is one per symbol, so accepting
 *   a suggestion would erase it;
 * - Symbols whose statement names an ADR country, or whose withholding rows name
 *   several countries: the broker's evidence is better, and an override would
 *   silence the conflict. Payments in lieu do not count, as in the parser;
 * - Symbols with several ISINs: an override applies to the symbol, a lookup to
 *   one ISIN;
 * - Symbols without an ordinary dividend: payments in lieu ignore overrides.
 */
export function findIssuerLookups(args: {
  trades: readonly SymbolCountrySource[];
  dividends: readonly (SymbolCountrySource &
    AdrCountrySource & { kind?: PaymentKind | undefined })[];
  withholdingTaxes: readonly Pick<
    RawWithholdingTax,
    'symbol' | 'kind' | 'taxCountry'
  >[];
  overrides: readonly { symbol: string }[];
}): Map<string, string> {
  const excluded = new Set(args.overrides.map((o) => o.symbol));
  const taxCountries = new Map<string, string>();
  for (const { symbol, kind, taxCountry } of args.withholdingTaxes) {
    if (!taxCountry || kind === 'payment-in-lieu') continue;
    if ((taxCountries.get(symbol) ?? taxCountry) !== taxCountry) {
      excluded.add(symbol);
    }
    taxCountries.set(symbol, taxCountry);
  }
  const withDividend = new Set<string>();
  for (const row of args.dividends) {
    if (row.adrCountry) excluded.add(row.symbol);
    if (row.kind !== 'payment-in-lieu') withDividend.add(row.symbol);
  }
  const isins = new Map<string, string>();
  for (const row of [...args.trades, ...args.dividends]) {
    const isin = row.isin?.trim().toUpperCase();
    if (!isin) continue;
    if ((isins.get(row.symbol) ?? isin) !== isin) excluded.add(row.symbol);
    isins.set(row.symbol, isin);
  }
  return new Map(
    [...isins].filter(
      ([symbol, isin]) =>
        withDividend.has(symbol) &&
        !excluded.has(symbol) &&
        isinToCountry({ isin }) === 'US' &&
        isValidIsin(isin),
    ),
  );
}

/**
 * What a GLEIF record says about the dividend country:
 *
 * - `matches`: the country in use now;
 * - `suggest`: another country, which the user may accept;
 * - `head-office-differs`, `jurisdiction-differs`: no suggestion. Treaties follow
 *   tax residence, which can be the place of management (OECD MC art. 4);
 * - `no-treaty-rate`: no suggestion. Companies registered in such a country (e.g.
 *   KY, HK) are often tax resident elsewhere, and accepting it would raise the
 *   cap to 19%.
 */
export type IssuerAssessment =
  | 'matches'
  | 'suggest'
  | 'head-office-differs'
  | 'jurisdiction-differs'
  | 'no-treaty-rate';

export function assessIssuer(args: {
  issuer: GleifIssuer;
  /** Dividend country in use now. */
  currentCountry: string;
}): IssuerAssessment {
  const { country, headquartersCountry, jurisdiction } = args.issuer;
  if (country !== headquartersCountry) return 'head-office-differs';
  if (jurisdiction !== country && !jurisdiction.startsWith(`${country}-`)) {
    return 'jurisdiction-differs';
  }
  if (country === args.currentCountry) return 'matches';
  return TREATY_DIVIDEND_RATE_MAP.has(country) ? 'suggest' : 'no-treaty-rate';
}

/**
 * Store the issuer's country for the dividends of a symbol; capital gains keep
 * the ISIN country. The rows are read again, because they may have changed
 * since the lookup of `isin`. Returns `false` and changes nothing when the
 * symbol no longer qualifies for that ISIN.
 */
export async function acceptIssuerCountry(args: {
  sessionId: string;
  symbol: string;
  isin: string;
  country: string;
}): Promise<boolean> {
  const { sessionId, symbol, isin, country } = args;
  return db.transaction(
    'rw',
    [db.trades, db.dividends, db.withholdingTaxes, db.symbolCountryOverrides],
    async () => {
      const key = { sessionId, symbol };
      const [trades, dividends, withholdingTaxes, overrides] =
        await Promise.all([
          db.trades.where(key).toArray(),
          db.dividends.where(key).toArray(),
          db.withholdingTaxes
            .where('sessionId')
            .equals(sessionId)
            .filter((row) => row.symbol === symbol)
            .toArray(),
          db.symbolCountryOverrides.where(key).toArray(),
        ]);
      const lookups = findIssuerLookups({
        trades,
        dividends,
        withholdingTaxes,
        overrides,
      });
      if (lookups.get(symbol) !== isin) return false;
      await db.symbolCountryOverrides.add({
        ...key,
        country,
        scope: 'dividends',
      });
      return true;
    },
  );
}

export interface DividendCountryInfo {
  country: string;
  source: 'isin' | 'session' | 'override' | 'unknown';
  /** Scope of the symbol's override, when one exists. */
  overrideScope?: OverrideScope | undefined;
}

/**
 * The country the calculator would use for an ordinary dividend of `symbol`
 * (same maps as `calculateSessionTaxes`). `isin` is the one being entered,
 * which may not be saved yet. `excludeDividendId` is the dividend being edited:
 * its stored ISIN may be about to change, so it must not count.
 */
export async function resolveDividendCountry(args: {
  sessionId: string;
  symbol: string;
  isin?: string | undefined;
  excludeDividendId?: number | undefined;
}): Promise<DividendCountryInfo> {
  const symbol = args.symbol.trim().toUpperCase();
  const isin = args.isin?.trim() || undefined;
  const [trades, dividends, overrides] = await Promise.all([
    db.trades.where('sessionId').equals(args.sessionId).toArray(),
    db.dividends
      .where('sessionId')
      .equals(args.sessionId)
      .filter((d) => d.id !== args.excludeDividendId)
      .toArray(),
    db.symbolCountryOverrides
      .where('sessionId')
      .equals(args.sessionId)
      .toArray(),
  ]);
  const own: SymbolCountryOverrideRecord | undefined = overrides.find(
    (o) => o.symbol === symbol,
  );
  const overrideScope = own ? (own.scope ?? 'both') : undefined;
  const maps = buildSymbolCountryMaps({
    trades,
    dividends: isin ? [...dividends, { symbol, isin }] : dividends,
    overrides,
  });
  const country = maps.dividends.get(symbol) ?? 'XX';
  if (own && overrideScope !== 'gains') {
    return { country, source: 'override', overrideScope };
  }
  if (country === 'XX') return { country, source: 'unknown', overrideScope };
  const fromIsin = isin !== undefined && isinToCountry({ isin }) === country;
  return {
    country,
    source: fromIsin ? 'isin' : 'session',
    overrideScope,
  };
}
