import type { Outcome, Run, TestResult } from './types';
import { FeedError, safeUrl, testId } from './vitest';

/** Minimal slices of the GitHub REST API we rely on. */
export interface GhWorkflowRun {
  id: number;
  name?: string | null;
  display_title?: string;
  run_number: number;
  run_attempt?: number;
  status: string | null;
  conclusion: string | null;
  head_branch: string | null;
  head_sha: string;
  html_url: string;
  path?: string;
  created_at: string;
  run_started_at?: string;
}
export interface GhStep {
  name: string;
  status: string;
  conclusion: string | null;
  number: number;
}
export interface GhJob {
  id: number;
  run_id: number;
  run_attempt?: number;
  name: string;
  status: string;
  conclusion: string | null;
  started_at: string | null;
  completed_at: string | null;
  html_url: string | null;
  workflow_name?: string | null;
  steps?: GhStep[];
}

export function mapConclusion(conclusion: string | null): Outcome {
  switch (conclusion) {
    case 'success':
      return 'passed';
    case 'failure':
    case 'timed_out':
    case 'startup_failure':
      return 'failed';
    default:
      return 'skipped'; // cancelled, skipped, neutral, action_required, stale, null
  }
}

/**
 * Turn one workflow run + all its jobs (every attempt, via `filter=all`) into a Run.
 * Each job name is one "test"; its final attempt decides the outcome and earlier
 * attempts count as retries — so a job that failed then passed on re-run haunts as a ghost.
 */
export function runFromGithub(run: GhWorkflowRun, jobs: readonly GhJob[]): Run {
  const workflow = run.name ?? 'workflow';
  const file = run.path ?? `.github/workflows/${workflow}`;
  const byName = new Map<string, GhJob[]>();
  for (const j of jobs) {
    const list = byName.get(j.name) ?? [];
    list.push(j);
    byName.set(j.name, list);
  }
  const tests: TestResult[] = [];
  for (const [name, attempts] of byName) {
    attempts.sort((a, b) => (a.run_attempt ?? 1) - (b.run_attempt ?? 1) || a.id - b.id);
    const final = attempts[attempts.length - 1]!;
    const outcome = mapConclusion(final.conclusion);
    const failedSteps = (final.steps ?? []).filter((s) => mapConclusion(s.conclusion) === 'failed');
    const earlierFailures = attempts.slice(0, -1).filter((a) => mapConclusion(a.conclusion) === 'failed').length;
    const start = final.started_at ? Date.parse(final.started_at) : NaN;
    const end = final.completed_at ? Date.parse(final.completed_at) : NaN;
    tests.push({
      id: testId(file, [workflow], name),
      name,
      suite: [workflow],
      file,
      outcome,
      durationMs: Number.isFinite(end - start) ? Math.max(0, end - start) : 0,
      retries: outcome === 'passed' ? earlierFailures : 0,
      failureMessages: failedSteps.map((s) => `Step ${s.number} “${s.name}” ${s.conclusion}`),
      url: safeUrl(final.html_url ?? run.html_url),
      notes: (final.steps ?? []).map((s) => `${s.conclusion ?? s.status} · ${s.name}`),
    });
  }
  const startedAt = Date.parse(run.run_started_at ?? run.created_at);
  return {
    id: `gh-${run.id}`,
    source: 'github',
    label: `${workflow} #${run.run_number}${run.display_title ? ` — ${run.display_title}` : ''}`,
    startedAt: Number.isFinite(startedAt) ? startedAt : 0,
    tests,
    url: safeUrl(run.html_url),
    branch: run.head_branch ?? undefined,
    commit: run.head_sha?.slice(0, 7),
  };
}

export interface GithubFeedOptions {
  repo: string; // "owner/name"
  branch?: string;
  workflow?: string; // workflow file name or id, optional
  runs?: number;
  token?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export function parseRepo(input: string): { owner: string; name: string } {
  const cleaned = input.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
  const m = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(cleaned);
  if (!m) throw new FeedError('Repository must look like "owner/name".');
  return { owner: m[1]!, name: m[2]! };
}

async function gh<T>(url: string, o: GithubFeedOptions): Promise<T> {
  const f = o.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (o.token) headers.Authorization = `Bearer ${o.token}`;
  const res = await f(url, { headers, signal: o.signal });
  if (res.status === 404) throw new FeedError('Repository or workflow not found (private repos need a token).');
  if (res.status === 401) throw new FeedError('GitHub rejected the token.');
  if (res.status === 403 || res.status === 429) {
    throw new FeedError('GitHub API rate limit reached — add a token or try again later.');
  }
  if (!res.ok) throw new FeedError(`GitHub API error ${res.status}.`);
  return (await res.json()) as T;
}

/** Fetch the latest completed workflow runs (and their jobs) for a public or token-accessible repo. */
export async function fetchGithubRuns(o: GithubFeedOptions): Promise<Run[]> {
  const { owner, name } = parseRepo(o.repo);
  const base = `https://api.github.com/repos/${owner}/${name}/actions`;
  const per = Math.min(Math.max(o.runs ?? 12, 1), 30);
  const q = new URLSearchParams({ per_page: String(per), status: 'completed' });
  if (o.branch) q.set('branch', o.branch);
  const listUrl = o.workflow
    ? `${base}/workflows/${encodeURIComponent(o.workflow)}/runs?${q}`
    : `${base}/runs?${q}`;
  const list = await gh<{ workflow_runs: GhWorkflowRun[] }>(listUrl, o);
  if (!list.workflow_runs?.length) throw new FeedError('No completed workflow runs found for that repository.');
  const runs = await Promise.all(
    list.workflow_runs.map(async (r) => {
      const jobs = await gh<{ jobs: GhJob[] }>(`${base}/runs/${r.id}/jobs?filter=all&per_page=100`, o);
      return runFromGithub(r, jobs.jobs ?? []);
    }),
  );
  const withJobs = runs.filter((r) => r.tests.length > 0);
  if (!withJobs.length) throw new FeedError('Those workflow runs have no jobs to show.');
  return withJobs;
}
