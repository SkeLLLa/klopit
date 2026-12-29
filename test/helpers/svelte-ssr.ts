import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

import { compile } from 'svelte/compiler';

/**
 * Lets tests import `.svelte` files and render them on the server, without a
 * browser. Call it first, then load the component with `await import()`.
 */
export function enableSvelteImports(): void {
  registerHooks({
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
