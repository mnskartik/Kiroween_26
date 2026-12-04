import { existsSync, readFileSync, watch } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Dev-only plugin: watches public/crypt-results.json (written by the Crypt CI
 * Vitest reporter) and pushes every new report to the browser over Vite's
 * existing HMR websocket, so the graveyard re-grows live as tests re-run.
 */
export function cryptLive(): Plugin {
  return {
    name: 'crypt-ci-live',
    apply: 'serve',
    configureServer(server) {
      // Vitest also boots a Vite server; it has no browser to push to, and a watcher would keep it alive.
      if (process.env.VITEST) return;
      const file = resolve(server.config.root, 'public/crypt-results.json');
      let timer: ReturnType<typeof setTimeout> | undefined;
      const push = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!existsSync(file)) return;
          try {
            const data = JSON.parse(readFileSync(file, 'utf8'));
            server.ws.send({ type: 'custom', event: 'crypt:results', data });
            server.config.logger.info('[crypt-ci] new test results pushed to the graveyard');
          } catch {
            /* partially written file — the next change event will retry */
          }
        }, 120);
      };
      const dir = resolve(server.config.root, 'public');
      if (existsSync(dir)) {
        const watcher = watch(dir, (_evt, name) => {
          if (name === 'crypt-results.json') push();
        });
        server.httpServer?.once('close', () => watcher.close());
      }
    },
  };
}
