import type { Outcome, Run, SourceKind, TestResult } from './types';

/** Shape of Vitest's built-in `--reporter=json` output (Jest-compatible). */
export interface VitestJsonAssertion {
  ancestorTitles?: string[];
  fullName?: string;
  title: string;
  status: string;
  duration?: number | null;
  failureMessages?: string[] | null;
  /** Non-standard: added by the Crypt CI reporter, tolerated if present. */
  retryCount?: number;
}
export interface VitestJsonFile {
  name: string;
  assertionResults: VitestJsonAssertion[];
  message?: string;
  status?: string;
}
export interface VitestJsonReport {
  startTime?: number;
  success?: boolean;
  testResults: VitestJsonFile[];
}

/** File written by reporters/crypt-reporter.ts — a rolling history of runs. */
export interface CryptHistoryFile {
  format: 'crypt-ci/v1';
  runs: Run[];
}

export class FeedError extends Error {}

export function mapStatus(status: string): Outcome {
  switch (status) {
    case 'passed':
    case 'pass':
      return 'passed';
    case 'failed':
    case 'fail':
      return 'failed';
    default:
      // pending | skipped | todo | disabled | focused-out
      return 'skipped';
  }
}

/** Strip absolute prefixes so ids are stable across machines. */
export function relativise(path: string): string {
  const p = path.replace(/\\/g, '/');
  for (const marker of ['/tests/', '/test/', '/src/', '/__tests__/', '/spec/']) {
    const i = p.lastIndexOf(marker);
    if (i >= 0) return p.slice(i + 1);
  }
  const parts = p.split('/').filter(Boolean);
  return parts.slice(-2).join('/') || p;
}

export function testId(file: string, suite: readonly string[], name: string): string {
  return [file, ...suite, name].join(' › ');
}

const ANSI = /\u001b\[[0-9;]*m/g;
export const stripAnsi = (s: string) => s.replace(ANSI, '');

export function parseVitestReport(
  report: VitestJsonReport,
  opts: { id?: string; label?: string; source?: SourceKind; startedAt?: number } = {},
): Run {
  if (!report || !Array.isArray(report.testResults)) {
    throw new FeedError('Not a Vitest JSON report: missing "testResults" array.');
  }
  const tests: TestResult[] = [];
  for (const file of report.testResults) {
    const rel = relativise(String(file.name ?? 'unknown'));
    const assertions = Array.isArray(file.assertionResults) ? file.assertionResults : [];
    if (assertions.length === 0 && file.status === 'failed') {
      // A file that failed to even load (syntax error, import crash) → one tombstone for the file.
      tests.push({
        id: testId(rel, [], '(file failed to load)'),
        name: '(file failed to load)',
        suite: [],
        file: rel,
        outcome: 'failed',
        durationMs: 0,
        retries: 0,
        failureMessages: file.message ? [stripAnsi(file.message)] : [],
      });
    }
    for (const a of assertions) {
      const suite = (a.ancestorTitles ?? []).map(String);
      const name = String(a.title ?? a.fullName ?? 'unnamed');
      tests.push({
        id: testId(rel, suite, name),
        name,
        suite,
        file: rel,
        outcome: mapStatus(String(a.status)),
        durationMs: Math.max(0, Number(a.duration) || 0),
        retries: Math.max(0, Math.floor(Number(a.retryCount) || 0)),
        failureMessages: (a.failureMessages ?? []).map((m) => stripAnsi(String(m))),
      });
    }
  }
  const startedAt = opts.startedAt ?? report.startTime ?? Date.now();
  return {
    id: opts.id ?? `vitest-${startedAt}`,
    source: opts.source ?? 'vitest',
    label: opts.label ?? `Vitest run · ${new Date(startedAt).toLocaleString()}`,
    startedAt,
    tests,
  };
}

/** Only http(s) links survive; anything else (javascript:, data:, junk) is dropped. */
export function safeUrl(u: unknown): string | undefined {
  if (typeof u !== 'string') return undefined;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => str(x)) : []);
const nonNeg = (v: unknown, int = false): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return int ? Math.floor(n) : n;
};

/** Rebuild a test from untrusted JSON, so the UI can rely on every field's type. */
export function sanitizeTest(raw: unknown): TestResult | null {
  const t = raw as Record<string, unknown> | null;
  if (!t || typeof t !== 'object') return null;
  const name = str(t.name, 'unnamed');
  const file = str(t.file, 'unknown');
  const suite = strList(t.suite);
  const outcome = t.outcome === 'passed' || t.outcome === 'failed' || t.outcome === 'skipped' ? t.outcome : mapStatus(str(t.outcome));
  const notes = strList(t.notes);
  return {
    id: str(t.id) || testId(file, suite, name),
    name,
    suite,
    file,
    outcome,
    durationMs: nonNeg(t.durationMs),
    retries: nonNeg(t.retries, true),
    failureMessages: strList(t.failureMessages).map(stripAnsi),
    url: safeUrl(t.url),
    notes: notes.length ? notes : undefined,
  };
}

/** Rebuild a run from untrusted JSON; returns null if it is not recognisably a run. */
export function sanitizeRun(raw: unknown, source: SourceKind): Run | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.tests)) return null;
  const startedAt = Number(r.startedAt);
  if (!Number.isFinite(startedAt)) return null;
  const id = str(r.id) || `${source}-${startedAt}`;
  return {
    id,
    source,
    label: str(r.label, id) || id,
    startedAt,
    tests: r.tests.map(sanitizeTest).filter((t): t is TestResult => t !== null),
    url: safeUrl(r.url),
    branch: typeof r.branch === 'string' ? r.branch : undefined,
    commit: typeof r.commit === 'string' ? r.commit.slice(0, 12) : undefined,
  };
}

/** Accepts either a Vitest JSON report or a Crypt CI history file. */
export function parseAnyReport(json: unknown, source: SourceKind = 'vitest'): Run[] {
  const obj = json as Partial<CryptHistoryFile> & Partial<VitestJsonReport>;
  if (obj && obj.format === 'crypt-ci/v1' && Array.isArray(obj.runs)) {
    const runs = obj.runs.map((r) => sanitizeRun(r, source)).filter((r): r is Run => r !== null);
    if (runs.length === 0) throw new FeedError('Crypt history file contains no runs.');
    return runs;
  }
  if (obj && Array.isArray(obj.testResults)) return [parseVitestReport(obj as VitestJsonReport, { source })];
  throw new FeedError('Unrecognised file. Upload Vitest `--reporter=json` output or a crypt-results.json.');
}
