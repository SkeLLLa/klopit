import {
  fetchIssuerByIsin,
  GleifError,
  type GleifErrorCode,
  type GleifIssuer,
} from '../../core/gleif.js';

import { acceptIssuerCountry } from '#lib/services/country-overrides.js';

interface LookupTarget {
  sessionId: string;
  symbol: string;
  isin: string;
}

/** Lookup of one ISIN: what the row shows and what its buttons do. */
export interface IssuerLookupState {
  readonly loading: boolean;
  /** `null` = GLEIF has no company for the ISIN; undefined = no answer yet. */
  readonly issuer: GleifIssuer | null | undefined;
  readonly error: GleifErrorCode | undefined;
  /** Contacts GLEIF: call it from a click, never an effect. */
  check: () => Promise<void>;
  /**
   * Stores the country for dividends. Only the call that stores it returns
   * `true`; a refusal is shown as `issuerLookups.changed`.
   */
  accept: (country: string) => Promise<boolean>;
}

function createIssuerLookups() {
  /** One request at a time on the whole page, to stay below GLEIF's limit. */
  let busy = $state(false);
  /** Row that changed between a check and its acceptance. */
  let changed = $state<{ sessionId: string; symbol: string }>();
  // Keyed by session, symbol and ISIN, so a result never outlives the ISIN it
  // belongs to. Not reactive: only the entries change on screen.
  const lookups = new Map<string, IssuerLookupState>();

  function createLookup(
    target: LookupTarget,
    forget: () => void,
  ): IssuerLookupState {
    let loading = $state(false);
    let issuer = $state<GleifIssuer | null>();
    let error = $state<GleifErrorCode>();
    let accepting = false;

    return {
      get loading() {
        return loading;
      },
      get issuer() {
        return issuer;
      },
      get error() {
        return error;
      },
      async check() {
        if (busy) return;
        busy = true;
        loading = true;
        error = undefined;
        changed = undefined;
        try {
          issuer = (await fetchIssuerByIsin({ isin: target.isin })) ?? null;
        } catch (e) {
          error = e instanceof GleifError ? e.code : 'response';
        } finally {
          busy = false;
          loading = false;
        }
      },
      async accept(country) {
        // A second click would find the override of the first one and report
        // the saved country as refused.
        if (accepting) return false;
        accepting = true;
        let saved: boolean;
        try {
          saved = await acceptIssuerCountry({ ...target, country });
        } catch (e) {
          accepting = false;
          throw e;
        }
        forget();
        if (!saved) {
          changed = { sessionId: target.sessionId, symbol: target.symbol };
        }
        return saved;
      },
    };
  }

  return {
    get busy() {
      return busy;
    },
    get changed() {
      return changed;
    },
    of(target: LookupTarget): IssuerLookupState {
      const key = JSON.stringify([
        target.sessionId,
        target.symbol,
        target.isin,
      ]);
      let lookup = lookups.get(key);
      if (!lookup) {
        lookup = createLookup(target, () => lookups.delete(key));
        lookups.set(key, lookup);
      }
      return lookup;
    },
    /** Forgets every result; a running request still blocks the next one. */
    clear(): void {
      lookups.clear();
      changed = undefined;
    },
  };
}

export const issuerLookups = createIssuerLookups();
