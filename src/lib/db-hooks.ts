import { Dexie } from 'dexie';

import type { KlopitDB } from './db.js';

interface HasSessionId {
  sessionId?: string | undefined;
}

/**
 * Schedule a sessions.dataUpdatedAt bump for after the active transaction
 * commits. Using `on('complete')` avoids requiring callers to widen their
 * rw-transaction scope to include the `sessions` table.
 */
function scheduleStaleBump(db: KlopitDB, sessionId: string | undefined): void {
  if (!sessionId) return;
  // Dexie's typings declare currentTransaction as non-nullable, but at
  // runtime it can be null when invoked outside any active transaction
  // (e.g. when scheduleStaleBump is called via queueMicrotask itself).
  const trans = Dexie.currentTransaction as
    | typeof Dexie.currentTransaction
    | null;
  const fire = (): void => {
    void db.sessions.update(sessionId, { dataUpdatedAt: new Date() });
  };
  if (trans) {
    trans.on('complete', fire);
  } else {
    queueMicrotask(fire);
  }
}

/**
 * Register table-level hooks on every "source" table so any create / update /
 * delete bumps the owning session's `dataUpdatedAt`. Derived tables
 * (`tradeResults`, `dividendResults`, `creditInterestResults`, `taxSummaries`)
 * are NOT hooked — writing them is part of recalculation and must not mark the
 * session as stale.
 */
export function installStaleHooks(db: KlopitDB): void {
  const sourceTables = [
    db.trades,
    db.dividends,
    db.creditInterests,
    db.withholdingTaxes,
    db.transactionFees,
    db.carryInPositions,
    db.corporateActions,
    db.symbolCountryOverrides,
    db.priorLosses,
    db.otherCosts,
  ];

  for (const table of sourceTables) {
    table.hook('creating', function (_primKey, obj: HasSessionId) {
      scheduleStaleBump(db, obj.sessionId);
    });

    table.hook(
      'updating',
      function (modifications: HasSessionId, _primKey, obj: HasSessionId) {
        scheduleStaleBump(db, modifications.sessionId ?? obj.sessionId);
      },
    );

    table.hook('deleting', function (_primKey, obj: HasSessionId) {
      scheduleStaleBump(db, obj.sessionId);
    });
  }
}

const RELOAD_NOTICE = {
  en: {
    text: 'kloPIT was updated in another tab. Saved data is safe, but this tab can no longer save changes. Reload the page to continue.',
    button: 'Reload',
  },
  pl: {
    text: 'kloPIT został zaktualizowany w innej karcie. Zapisane dane są bezpieczne, ale ta karta nie może już zapisywać zmian. Odśwież stronę, aby kontynuować.',
    button: 'Odśwież',
  },
  uk: {
    text: 'kloPIT оновлено в іншій вкладці. Збережені дані в безпеці, але ця вкладка більше не може зберігати зміни. Перезавантажте сторінку, щоб продовжити.',
    button: 'Перезавантажити',
  },
};

/**
 * A banner, not an automatic reload or `alert`: the user can still copy text
 * from an open form, and running transactions are not held up.
 */
function showReloadNotice(): void {
  if (typeof document === 'undefined') return;
  const lang = document.documentElement.lang.slice(0, 2);
  const notice =
    lang === 'pl' || lang === 'uk' ? RELOAD_NOTICE[lang] : RELOAD_NOTICE.en;
  const banner = document.createElement('div');
  banner.setAttribute('role', 'alert');
  banner.className =
    'fixed inset-x-0 top-0 z-50 flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-4 py-3 text-sm text-amber-950 shadow-lg';
  const button = document.createElement('button');
  button.type = 'button';
  button.className =
    'rounded-md bg-amber-900 px-3 py-1.5 font-medium text-white hover:bg-amber-800';
  button.textContent = notice.button;
  button.addEventListener('click', () => {
    location.reload();
  });
  banner.append(notice.text, button);
  document.body.append(banner);
}

/**
 * When a newer app version in another tab upgrades the database, close this
 * tab's connection for good. Dexie's default handler would reopen the upgraded
 * database on the next query, and the old code would then store results of the
 * old rules as current. Transactions already running still complete.
 */
export function closeOnUpgrade(args: {
  db: KlopitDB;
  notify?: (() => void) | undefined;
}): void {
  const { db, notify = showReloadNotice } = args;
  db.on('versionchange', (event: IDBVersionChangeEvent) => {
    // The database is being deleted, not upgraded: Dexie's default applies.
    if (!event.newVersion) return undefined;
    db.close({ disableAutoOpen: true });
    notify();
    return false; // skips the default handler
  });
}
