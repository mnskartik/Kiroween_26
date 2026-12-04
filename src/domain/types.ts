/** Normalised outcome of a single test (or CI job) in one run. */
export type Outcome = 'passed' | 'failed' | 'skipped';

/** What the crypt renders for a test. */
export type Spirit = 'plant' | 'tombstone' | 'ghost' | 'dormant';

export const SPIRITS: readonly Spirit[] = ['plant', 'tombstone', 'ghost', 'dormant'];

export interface TestResult {
  /** Stable identity across runs: file + suite path + name. */
  id: string;
  name: string;
  /** Ancestor describe() titles (or the workflow name for CI jobs). */
  suite: string[];
  /** Test file (or workflow file) — becomes the "plot" in the graveyard. */
  file: string;
  outcome: Outcome;
  durationMs: number;
  /** Retries needed before the final outcome (Vitest `retry`, GitHub re-run attempts). */
  retries: number;
  failureMessages: string[];
  /** Optional deep link (e.g. GitHub job URL). */
  url?: string;
  /** Optional extra detail lines (e.g. failed CI steps). */
  notes?: string[];
}

export type SourceKind = 'demo' | 'vitest' | 'github' | 'self';

export interface Run {
  id: string;
  source: SourceKind;
  label: string;
  /** Epoch ms. */
  startedAt: number;
  tests: TestResult[];
  url?: string;
  branch?: string;
  commit?: string;
}

/** A test as it lives in the crypt: latest result + its history. */
export interface Grave {
  id: string;
  name: string;
  file: string;
  suite: string[];
  spirit: Spirit;
  latest: TestResult;
  /** Outcomes oldest → newest, aligned to the runs considered (missing = undefined). */
  history: (Outcome | undefined)[];
  /** 0..1 — share of pass/fail flips across the considered history. */
  flakiness: number;
}

export interface CryptSnapshot {
  runs: Run[];
  /** Index into `runs` that the graves reflect. */
  runIndex: number;
  graves: Grave[];
}
