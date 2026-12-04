import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { layoutGraves, SPACING } from '../src/domain/layout';
import { buildSnapshot } from '../src/domain/history';
import { runs } from './arbitraries';
import { demoRuns } from '../src/feeds/demo';

describe('layoutGraves', () => {
  it('places every grave exactly once', () => {
    fc.assert(
      fc.property(runs, (rs) => {
        const { graves } = buildSnapshot(rs);
        const l = layoutGraves(graves);
        return l.placements.size === graves.length && graves.every((g) => l.placements.has(g.id));
      }),
    );
  });

  it('no two graves overlap', () => {
    fc.assert(
      fc.property(runs, (rs) => {
        const ps = [...layoutGraves(buildSnapshot(rs).graves).placements.values()];
        for (let i = 0; i < ps.length; i++)
          for (let j = i + 1; j < ps.length; j++)
            if (Math.hypot(ps[i]!.x - ps[j]!.x, ps[i]!.z - ps[j]!.z) < SPACING * 0.6) return false;
        return true;
      }),
    );
  });

  it('is deterministic — the same tests grow in the same spot', () => {
    const g = buildSnapshot(demoRuns(5)).graves;
    const a = layoutGraves(g);
    const b = layoutGraves([...g].reverse());
    for (const [id, p] of a.placements) expect(b.placements.get(id)).toEqual(p);
  });

  it('plots do not overlap each other', () => {
    const { plots } = layoutGraves(buildSnapshot(demoRuns(12)).graves);
    for (let i = 0; i < plots.length; i++)
      for (let j = i + 1; j < plots.length; j++) {
        const a = plots[i]!;
        const b = plots[j]!;
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.z + a.depth <= b.z || b.z + b.depth <= a.z;
        expect(apart, `${a.file} vs ${b.file}`).toBe(true);
      }
  });
});
