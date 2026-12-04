import type { Outcome, Run, TestResult } from '../domain/types';
import { testId } from '../domain/vitest';

/** mulberry32 — tiny seeded PRNG so the demo is reproducible. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Personality =
  | { kind: 'stable' }
  | { kind: 'breaks'; at: number }
  | { kind: 'fixed'; at: number }
  | { kind: 'flaky'; p: number }
  | { kind: 'retry'; p: number }
  | { kind: 'skipped' };

interface DemoTest {
  file: string;
  suite: string[];
  name: string;
  baseMs: number;
  personality: Personality;
}

const FILES: Record<string, [string, string[]]> = {
  'src/auth/session.test.ts': ['SessionStore', ['creates a session on login', 'expires idle sessions', 'rotates refresh tokens', 'rejects forged cookies', 'revokes all sessions on password change', 'survives clock skew of 30s']],
  'src/auth/oauth.test.ts': ['OAuth callback', ['exchanges the code for a token', 'rejects mismatched state', 'handles provider timeouts', 'links an existing account']],
  'src/billing/invoice.test.ts': ['Invoice', ['sums line items', 'applies percentage discounts', 'rounds half-even', 'adds VAT for EU customers', 'renders the PDF footer', 'voids a paid invoice']],
  'src/billing/webhooks.test.ts': ['Stripe webhooks', ['verifies signatures', 'is idempotent on replays', 'marks subscription past_due', 'emails a dunning notice']],
  'src/api/routes.test.ts': ['GET /api/projects', ['paginates with cursors', 'filters archived projects', 'returns 404 for others’ projects', 'caches for 30 seconds', 'streams large exports']],
  'src/api/ratelimit.test.ts': ['RateLimiter', ['allows bursts up to the bucket size', 'refills tokens over time', 'isolates tenants', 'returns Retry-After']],
  'src/ui/Button.test.tsx': ['<Button>', ['renders its label', 'is keyboard focusable', 'shows a spinner while loading', 'forwards refs']],
  'src/ui/Modal.test.tsx': ['<Modal>', ['traps focus', 'closes on Escape', 'restores focus on close', 'animates in and out']],
  'src/search/index.test.ts': ['SearchIndex', ['tokenises unicode', 'ranks exact matches first', 'supports prefix queries', 'rebuilds incrementally', 'debounces typing']],
  'src/jobs/queue.test.ts': ['JobQueue', ['processes jobs in order', 'retries with backoff', 'dead-letters after 5 attempts', 'drains on shutdown', 'respects concurrency']],
  'e2e/checkout.spec.ts': ['Checkout flow', ['adds an item to the cart', 'pays with a saved card', 'shows the receipt', 'handles 3-D Secure']],
  'e2e/onboarding.spec.ts': ['Onboarding', ['signs up with email', 'invites a teammate', 'creates the first project']],
};

/** Hand-picked troublemakers so the demo always tells a story. */
const CAST: Record<string, Personality> = {
  'survives clock skew of 30s': { kind: 'flaky', p: 0.4 },
  'handles provider timeouts': { kind: 'retry', p: 0.6 },
  'rounds half-even': { kind: 'breaks', at: 8 },
  'is idempotent on replays': { kind: 'fixed', at: 6 },
  'caches for 30 seconds': { kind: 'flaky', p: 0.35 },
  'refills tokens over time': { kind: 'retry', p: 0.5 },
  'animates in and out': { kind: 'flaky', p: 0.45 },
  'rebuilds incrementally': { kind: 'breaks', at: 10 },
  'debounces typing': { kind: 'skipped' },
  'drains on shutdown': { kind: 'flaky', p: 0.3 },
  'handles 3-D Secure': { kind: 'flaky', p: 0.5 },
  'streams large exports': { kind: 'skipped' },
  'invites a teammate': { kind: 'breaks', at: 11 },
  'emails a dunning notice': { kind: 'fixed', at: 9 },
};

function cast(): DemoTest[] {
  const r = rng(1031);
  const out: DemoTest[] = [];
  for (const [file, [suite, names]] of Object.entries(FILES)) {
    for (const name of names) {
      out.push({
        file,
        suite: [suite],
        name,
        baseMs: Math.round((file.startsWith('e2e') ? 800 : 4) + r() * (file.startsWith('e2e') ? 2400 : 120)),
        personality: CAST[name] ?? { kind: 'stable' },
      });
    }
  }
  return out;
}

const FAILURES = [
  'AssertionError: expected 41.99 to equal 42',
  'TimeoutError: test timed out after 5000ms',
  'TypeError: Cannot read properties of undefined (reading "id")',
  'Error: connect ECONNREFUSED 127.0.0.1:5432',
  'AssertionError: expected [ …(3) ] to have a length of 4 but got 3',
  'Error: element <dialog> is not visible',
];

function outcomeFor(p: Personality, run: number, r: () => number): { outcome: Outcome; retries: number } {
  switch (p.kind) {
    case 'stable':
      return { outcome: 'passed', retries: 0 };
    case 'skipped':
      return { outcome: 'skipped', retries: 0 };
    case 'breaks':
      return { outcome: run >= p.at ? 'failed' : 'passed', retries: 0 };
    case 'fixed':
      return { outcome: run >= p.at ? 'passed' : 'failed', retries: 0 };
    case 'flaky':
      return { outcome: r() < p.p ? 'failed' : 'passed', retries: 0 };
    case 'retry': {
      const needed = r() < p.p ? 1 + Math.floor(r() * 2) : 0;
      return { outcome: 'passed', retries: needed };
    }
  }
}

export const DEMO_START = Date.UTC(2026, 9, 1, 9, 0, 0);
const HOUR = 3_600_000;

export function demoRun(index: number, seed = 7): Run {
  const r = rng(seed * 997 + index * 7919);
  const tests: TestResult[] = cast().map((t) => {
    const { outcome, retries } = outcomeFor(t.personality, index, r);
    const jitter = 0.7 + r() * 0.6;
    return {
      id: testId(t.file, t.suite, t.name),
      name: t.name,
      suite: t.suite,
      file: t.file,
      outcome,
      durationMs: outcome === 'skipped' ? 0 : Math.round(t.baseMs * jitter * (1 + retries)),
      retries,
      failureMessages: outcome === 'failed' ? [FAILURES[Math.floor(r() * FAILURES.length)]!] : [],
    };
  });
  const sha = (Math.floor(rng(index + 3)() * 0xfffffff) >>> 0).toString(16).padStart(7, '0');
  return {
    id: `demo-${index}`,
    source: 'demo',
    label: `Nightly #${index + 1}`,
    startedAt: DEMO_START + index * 6 * HOUR,
    tests,
    branch: 'main',
    commit: sha,
  };
}

export function demoRuns(count = 12): Run[] {
  return Array.from({ length: count }, (_, i) => demoRun(i));
}
