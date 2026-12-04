import { classify, flakiness, FLAKE_WINDOW } from './classify';
import type { CryptSnapshot, Grave, Run, Spirit, TestResult } from './types';

/** Sort runs oldest → newest and drop duplicate ids (last one wins). */
export function normaliseRuns(runs: readonly Run[]): Run[] {
  const byId = new Map<string, Run>();
  for (const r of runs) byId.set(r.id, r);
  return [...byId.values()].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
}

/**
 * Build the graves as of `runs[runIndex]`.
 *
 * The crypt "carries forward": every test seen in the flake window (the last
 * FLAKE_WINDOW runs up to and including runIndex) gets exactly one grave, using its
 * most recent result. That way partial runs (Vitest watch mode re-running one file,
 * or GitHub repos with several workflows) still show the whole graveyard, while
 * tests deleted long ago fade out of it.
 */
export function buildSnapshot(runsIn: readonly Run[], runIndex?: number): CryptSnapshot {
  const runs = normaliseRuns(runsIn);
  if (runs.length === 0) return { runs, runIndex: -1, graves: [] };
  const idx = Math.min(Math.max(runIndex ?? runs.length - 1, 0), runs.length - 1);
  const windowRuns = runs.slice(Math.max(0, idx + 1 - FLAKE_WINDOW), idx + 1);
  const lookups = windowRuns.map((r) => new Map(r.tests.map((t) => [t.id, t])));

  // Most recent appearance of each test id within the window (newest run wins).
  const latestById = new Map<string, TestResult>();
  for (let i = lookups.length - 1; i >= 0; i--) {
    for (const [id, t] of lookups[i]!) if (!latestById.has(id)) latestById.set(id, t);
  }

  const graves: Grave[] = [];
  for (const [id, latest] of latestById) {
    const history = lookups.map((m) => m.get(id)?.outcome);
    graves.push({
      id,
      name: latest.name,
      file: latest.file,
      suite: latest.suite,
      spirit: classify(latest, history),
      latest,
      history,
      flakiness: flakiness(history),
    });
  }
  graves.sort((a, b) => a.file.localeCompare(b.file) || a.id.localeCompare(b.id));
  return { runs, runIndex: idx, graves };
}

export interface CryptStats {
  total: number;
  counts: Record<Spirit, number>;
  /** Passing share of decided (non-skipped) tests, 0..1. */
  passRate: number;
  durationMs: number;
}

export function stats(graves: readonly Grave[]): CryptStats {
  const counts: Record<Spirit, number> = { plant: 0, tombstone: 0, ghost: 0, dormant: 0 };
  let passed = 0;
  let decided = 0;
  let durationMs = 0;
  for (const g of graves) {
    counts[g.spirit]++;
    durationMs += g.latest.durationMs;
    if (g.latest.outcome !== 'skipped') {
      decided++;
      if (g.latest.outcome === 'passed') passed++;
    }
  }
  return { total: graves.length, counts, passRate: decided ? passed / decided : 1, durationMs };
}
