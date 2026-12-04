import type { Grave, Run, Spirit } from '../domain/types';
import type { CryptStats } from '../domain/history';

export const SPIRIT_LABEL: Record<Spirit, string> = {
  plant: 'Alive',
  tombstone: 'Dead',
  ghost: 'Haunting',
  dormant: 'Dormant',
};

/** Severity order used by the ledger: the things you must act on come first. */
export const SPIRIT_ORDER: Record<Spirit, number> = { tombstone: 0, ghost: 1, plant: 2, dormant: 3 };

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

export function ms(n: number): string {
  if (n < 1) return '<1 ms';
  if (n < 1000) return `${Math.round(n)} ms`;
  if (n < 60_000) return `${(n / 1000).toFixed(n < 10_000 ? 2 : 1)} s`;
  const m = Math.floor(n / 60_000);
  return `${m}m ${Math.round((n % 60_000) / 1000)}s`;
}

export function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

export function relTime(t: number, now = Date.now()): string {
  const d = now - t;
  const abs = Math.abs(d);
  const fmt = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (abs < 60_000) return 'just now';
  if (abs < 3_600_000) return fmt.format(-Math.round(d / 60_000), 'minute');
  if (abs < 86_400_000) return fmt.format(-Math.round(d / 3_600_000), 'hour');
  if (abs < 30 * 86_400_000) return fmt.format(-Math.round(d / 86_400_000), 'day');
  return new Date(t).toLocaleDateString();
}

/** One-line headline for the whole yard. */
export function verdict(s: CryptStats): string {
  const { tombstone: dead, ghost } = s.counts;
  if (s.total === 0) return 'The graveyard is empty.';
  if (s.passRate < 0.8) return `A blood moon rises — ${dead} graves freshly dug.`;
  if (dead > 0 && ghost > 0) return `${dead} dead, ${ghost} restless spirit${ghost === 1 ? '' : 's'}.`;
  if (dead > 0) return `${dead} fresh grave${dead === 1 ? '' : 's'} dug tonight.`;
  if (ghost > 0) return `Something stirs… ${ghost} restless spirit${ghost === 1 ? '' : 's'}.`;
  return 'All quiet in the graveyard.';
}

/** A short epitaph that explains *why* the test became what it is. */
export function epitaph(g: Grave, runs: readonly Run[], runIndex: number): string {
  const h = g.history;
  const decided = h.filter((o) => o === 'passed' || o === 'failed').length;
  switch (g.spirit) {
    case 'plant': {
      const streak = trailing(h, 'passed');
      return streak > 1
        ? `Thriving — ${streak} clean passes in a row.`
        : h.length > 1 && h[h.length - 2] === 'failed'
          ? 'Resurrected — it was dead last run and now grows again.'
          : 'Thriving — passed cleanly.';
    }
    case 'tombstone': {
      const deadFor = trailing(h, 'failed');
      const firstDead = runs[runIndex - deadFor + 1];
      return deadFor > 1
        ? `Here lies “${g.name}”. Dead for ${deadFor} runs, since ${firstDead?.label ?? 'long ago'}.`
        : `Here lies “${g.name}”. It passed last time and died in this run.`;
    }
    case 'ghost': {
      const fails = h.filter((o) => o === 'failed').length;
      if (g.latest.retries > 0)
        return `Passed only after ${g.latest.retries} ${g.latest.retries === 1 ? 'retry' : 'retries'}. It is not at rest.`;
      return `Flickers between worlds — failed ${fails} of the last ${decided} runs (flakiness ${pct(g.flakiness)}).`;
    }
    case 'dormant':
      return 'Sleeping — skipped or marked todo in this run.';
  }
}

function trailing(h: readonly (string | undefined)[], value: string): number {
  let n = 0;
  for (let i = h.length - 1; i >= 0 && h[i] === value; i--) n++;
  return n;
}
