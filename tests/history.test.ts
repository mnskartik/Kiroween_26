import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildSnapshot, normaliseRuns, stats } from '../src/domain/history';
import { FLAKE_WINDOW } from '../src/domain/classify';
import { runs } from './arbitraries';
import { demoRuns } from '../src/feeds/demo';

describe('buildSnapshot', () => {
  it('an empty history is an empty graveyard', () => {
    expect(buildSnapshot([])).toEqual({ runs: [], runIndex: -1, graves: [] });
  });

  it('every test in the selected run gets exactly one grave', () => {
    fc.assert(
      fc.property(runs, (rs) => {
        if (rs.length === 0) return true;
        const snap = buildSnapshot(rs);
        const ids = snap.graves.map((g) => g.id);
        const current = new Set(snap.runs[snap.runIndex]!.tests.map((t) => t.id));
        return new Set(ids).size === ids.length && [...current].every((id) => ids.includes(id));
      }),
    );
  });

  it('graves only come from runs inside the flake window', () => {
    fc.assert(
      fc.property(runs, (rs) => {
        const snap = buildSnapshot(rs);
        if (snap.runIndex < 0) return true;
        const window = snap.runs.slice(Math.max(0, snap.runIndex + 1 - FLAKE_WINDOW), snap.runIndex + 1);
        const seen = new Set(window.flatMap((r) => r.tests.map((t) => t.id)));
        return snap.graves.every((g) => seen.has(g.id) && g.history.length === window.length);
      }),
    );
  });

  it('is independent of input order', () => {
    fc.assert(
      fc.property(runs, (rs) => {
        const a = buildSnapshot(rs).graves.map((g) => `${g.id}:${g.spirit}`);
        const b = buildSnapshot([...rs].reverse()).graves.map((g) => `${g.id}:${g.spirit}`);
        return JSON.stringify(a) === JSON.stringify(b);
      }),
    );
  });

  it('stats counts add up to the number of graves', () => {
    fc.assert(
      fc.property(runs, (rs) => {
        const s = stats(buildSnapshot(rs).graves);
        const sum = s.counts.plant + s.counts.tombstone + s.counts.ghost + s.counts.dormant;
        return sum === s.total && s.passRate >= 0 && s.passRate <= 1;
      }),
    );
  });

  it('normaliseRuns sorts by time and de-duplicates ids', () => {
    const r = demoRuns(3);
    const out = normaliseRuns([r[2]!, r[0]!, r[1]!, r[0]!]);
    expect(out.map((x) => x.id)).toEqual(['demo-0', 'demo-1', 'demo-2']);
  });

  it('the demo tells a story: it has plants, tombstones and ghosts', () => {
    const s = stats(buildSnapshot(demoRuns(12)).graves);
    expect(s.counts.plant).toBeGreaterThan(20);
    expect(s.counts.tombstone).toBeGreaterThan(0);
    expect(s.counts.ghost).toBeGreaterThan(0);
    expect(s.counts.dormant).toBeGreaterThan(0);
  });
});
