import type { Outcome, Spirit, TestResult } from './types';

/** Number of most recent runs used to judge flakiness. */
export const FLAKE_WINDOW = 10;

/** Count pass↔fail transitions, ignoring skipped / missing entries. */
export function countFlips(history: readonly (Outcome | undefined)[]): number {
  let prev: Outcome | undefined;
  let flips = 0;
  for (const o of history) {
    if (o !== 'passed' && o !== 'failed') continue;
    if (prev !== undefined && prev !== o) flips++;
    prev = o;
  }
  return flips;
}

/**
 * Flakiness score in [0, 1]. The first pass↔fail transition is a genuine change
 * (a break or a fix) and is not counted; every flip after it is. So [P,F] → 0,
 * [P,F,P] → 1, [P,P,F,P,P] → 1/3.
 */
export function flakiness(history: readonly (Outcome | undefined)[]): number {
  const decided = history.filter((o) => o === 'passed' || o === 'failed').length;
  const flips = countFlips(history);
  if (decided < 3 || flips < 2) return 0;
  return (flips - 1) / (decided - 2);
}

/**
 * Decide which spirit a test becomes.
 *
 *  - dormant   : latest run skipped it (a seed waiting in the soil)
 *  - ghost     : flaky — passed only after retries, or flipped pass↔fail ≥ 2 times
 *                inside the flake window (pass→fail→pass or fail→pass→fail)
 *  - tombstone : latest run failed (and it is not flaky)
 *  - plant     : latest run passed cleanly
 *
 * A single transition is NOT flakiness: pass→fail is a genuine break (tombstone),
 * fail→pass is a fix (plant).
 */
export function classify(latest: TestResult, history: readonly (Outcome | undefined)[]): Spirit {
  if (latest.outcome === 'skipped') return 'dormant';
  if (latest.outcome === 'passed' && latest.retries > 0) return 'ghost';
  const window = history.slice(-FLAKE_WINDOW);
  if (countFlips(window) >= 2) return 'ghost';
  return latest.outcome === 'failed' ? 'tombstone' : 'plant';
}
