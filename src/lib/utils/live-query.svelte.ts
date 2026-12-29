import { liveQuery, type Observable } from 'dexie';

/**
 * Bridge Dexie liveQuery to Svelte 5 reactivity. `error` holds the last failure
 * until a later query succeeds.
 *
 * Dexie first runs the querier in a timeout, where Svelte cannot track what it
 * reads. Name the reactive values it uses in `deps`, so it runs once per
 * change. Without `deps` an extra call finds them.
 */
export function useLiveQuery<T>(
  querier: () => T | Promise<T>,
  options: { deps?: (() => unknown) | undefined } = {},
): {
  readonly current: T | undefined;
  readonly error: unknown;
} {
  let data: T | undefined = $state(undefined);
  let error: unknown = $state(undefined);

  $effect(() => {
    if (options.deps) {
      options.deps();
    } else {
      // Tracks the reads made before the first await. The subscription below
      // reports the same failure, so this one is dropped.
      (async () => querier())().catch(() => undefined);
    }

    const observable: Observable<T> = liveQuery(querier);
    const subscription = observable.subscribe({
      next: (value) => {
        data = value;
        error = undefined;
      },
      error: (err) => {
        console.error('liveQuery error:', err);
        error = err;
      },
    });
    return () => {
      subscription.unsubscribe();
    };
  });

  return {
    get current() {
      return data;
    },
    get error() {
      return error;
    },
  };
}
