import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

import type { Component } from 'svelte';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';

/**
 * Lets tests import `.svelte` files and render them on the server, without a
 * browser. Call it first, then load the component with `await import()`. The
 * components get the `useLiveQuery` below; see `renderWithData`.
 */
export function enableSvelteImports(): void {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (!specifier.endsWith('/live-query.svelte.js')) {
        return nextResolve(specifier, context);
      }
      return { url: import.meta.url, format: 'module', shortCircuit: true };
    },
    load(url, context, nextLoad) {
      if (!url.endsWith('.svelte')) return nextLoad(url, context);
      const filename = fileURLToPath(url);
      const { js } = compile(readFileSync(filename, 'utf8'), {
        filename,
        generate: 'server',
      });
      return { format: 'module', shortCircuit: true, source: js.code };
    },
  });
}

let queriers: (() => unknown)[] = [];
let answers: unknown[] = [];

/** Stands in for the app's `useLiveQuery`, which needs a browser. */
export function useLiveQuery(querier: () => unknown): {
  readonly current: unknown;
  readonly error: unknown;
} {
  const index = queriers.push(querier) - 1;
  return { current: answers[index], error: undefined };
}

/**
 * Renders a component with the answers of its live queries: the first render
 * collects the queries, the second one shows their results. `unanswered` is the
 * index of a query that is still running.
 */
export async function renderWithData<Props extends Record<string, unknown>>(
  component: Component<Props>,
  props: Props,
  unanswered?: number,
): Promise<{ body: string; queryCount: number }> {
  const renderOnce = () => {
    queriers = [];
    return render(component as Component, { props }).body;
  };
  answers = [];
  renderOnce();
  const results = await Promise.all(queriers.map(async (query) => query()));
  answers = results.map((result, index) =>
    index === unanswered ? undefined : result,
  );
  return { body: renderOnce(), queryCount: results.length };
}
