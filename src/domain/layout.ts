import type { Grave } from './types';

export interface Placement {
  id: string;
  x: number;
  z: number;
  /** Small deterministic yaw so the graveyard looks hand-planted. */
  rotation: number;
}

export interface Plot {
  file: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  count: number;
}

export interface Layout {
  placements: Map<string, Placement>;
  plots: Plot[];
  /** Half-extent of the whole yard, for camera framing. */
  radius: number;
  halfWidth: number;
  halfDepth: number;
}

export const SPACING = 1.6;
export const PLOT_GAP = 2.4;

/** FNV-1a — stable small hash for deterministic jitter. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic graveyard layout: one rectangular plot per test file, plots packed
 * in rows, each test placed on a grid cell inside its plot. Pure function of the
 * grave ids/files, so the same tests always grow in the same spot between runs.
 */
export function layoutGraves(graves: readonly Grave[], aspect = 1.3): Layout {
  const byFile = new Map<string, Grave[]>();
  for (const g of graves) {
    const list = byFile.get(g.file) ?? [];
    list.push(g);
    byFile.set(g.file, list);
  }
  const files = [...byFile.keys()].sort();
  const sizes = files.map((f) => {
    const n = byFile.get(f)!.length;
    const cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.4)));
    const rows = Math.ceil(n / cols);
    return { f, n, cols, rows, w: cols * SPACING, d: rows * SPACING };
  });

  // Pack plots into rows whose width roughly matches a square yard.
  const totalArea = sizes.reduce((a, s) => a + (s.w + PLOT_GAP) * (s.d + PLOT_GAP), 0);
  // `aspect` (viewport width / height, clamped) shapes the yard: wide screens get a wide yard,
  // portrait phones a tall one, so the graveyard fills the screen either way.
  const shape = Math.min(1.8, Math.max(0.55, aspect));
  const targetWidth = Math.max(Math.sqrt(totalArea * shape), ...sizes.map((s) => s.w), 0);

  const plots: Plot[] = [];
  const placements = new Map<string, Placement>();
  let cx = 0;
  let cz = 0;
  let rowDepth = 0;
  let maxX = 0;
  for (const s of sizes) {
    if (cx > 0 && cx + s.w > targetWidth) {
      cx = 0;
      cz += rowDepth + PLOT_GAP;
      rowDepth = 0;
    }
    plots.push({ file: s.f, x: cx, z: cz, width: s.w, depth: s.d, count: s.n });
    const list = byFile.get(s.f)!.slice().sort((a, b) => a.id.localeCompare(b.id));
    list.forEach((g, i) => {
      const col = i % s.cols;
      const row = Math.floor(i / s.cols);
      const h = hash(g.id);
      placements.set(g.id, {
        id: g.id,
        x: cx + (col + 0.5) * SPACING + (((h & 0xff) / 255) - 0.5) * 0.25,
        z: cz + (row + 0.5) * SPACING + ((((h >> 8) & 0xff) / 255) - 0.5) * 0.25,
        rotation: ((((h >> 16) & 0xff) / 255) - 0.5) * 0.5,
      });
    });
    cx += s.w + PLOT_GAP;
    maxX = Math.max(maxX, cx - PLOT_GAP);
    rowDepth = Math.max(rowDepth, s.d);
  }
  const maxZ = cz + rowDepth;

  // Centre everything on the origin.
  const ox = maxX / 2;
  const oz = maxZ / 2;
  for (const p of plots) {
    p.x -= ox;
    p.z -= oz;
  }
  for (const p of placements.values()) {
    p.x -= ox;
    p.z -= oz;
  }
  return {
    placements,
    plots,
    radius: Math.max(6, Math.hypot(maxX, maxZ) / 2),
    halfWidth: Math.max(3, maxX / 2),
    halfDepth: Math.max(3, maxZ / 2),
  };
}
