import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fetchGithubRuns, mapConclusion, parseRepo, runFromGithub, type GhJob, type GhWorkflowRun } from '../src/domain/github';
import { FeedError } from '../src/domain/vitest';
import { buildSnapshot } from '../src/domain/history';

const wr = (id: number, extra: Partial<GhWorkflowRun> = {}): GhWorkflowRun => ({
  id, name: 'CI', run_number: id, run_attempt: 1, status: 'completed', conclusion: 'success',
  head_branch: 'main', head_sha: 'abcdef1234567', html_url: `https://github.com/o/r/actions/runs/${id}`,
  path: '.github/workflows/ci.yml', created_at: new Date(1_730_000_000_000 + id * 1000).toISOString(), ...extra,
});
const job = (name: string, conclusion: string | null, attempt = 1, id = Math.random() * 1e9): GhJob => ({
  id, run_id: 1, run_attempt: attempt, name, status: 'completed', conclusion,
  started_at: '2026-10-01T00:00:00Z', completed_at: '2026-10-01T00:01:30Z', html_url: null,
  steps: [{ name: 'Run tests', status: 'completed', conclusion, number: 3 }],
});

describe('GitHub Actions mapping', () => {
  it('turns jobs into graves, collapsing attempts', () => {
    const run = runFromGithub(wr(1), [job('test (node 20)', 'failure', 1, 1), job('test (node 20)', 'success', 2, 2), job('lint', 'failure', 1, 3)]);
    const byName = Object.fromEntries(run.tests.map((t) => [t.name, t]));
    expect(run.tests).toHaveLength(2);
    expect(byName['test (node 20)']!.outcome).toBe('passed');
    expect(byName['test (node 20)']!.retries).toBe(1);
    expect(byName['lint']!.outcome).toBe('failed');
    expect(byName['lint']!.failureMessages[0]).toContain('Run tests');
    expect(byName['lint']!.durationMs).toBe(90_000);
  });

  it('a job that only passed on re-run becomes a ghost', () => {
    const run = runFromGithub(wr(1), [job('e2e', 'failure', 1, 1), job('e2e', 'success', 2, 2)]);
    expect(buildSnapshot([run]).graves[0]!.spirit).toBe('ghost');
  });

  it('mapConclusion covers every conclusion', () => {
    expect(mapConclusion('success')).toBe('passed');
    expect(mapConclusion('timed_out')).toBe('failed');
    expect(mapConclusion('cancelled')).toBe('skipped');
    expect(mapConclusion(null)).toBe('skipped');
    fc.assert(fc.property(fc.string(), (s) => ['passed', 'failed', 'skipped'].includes(mapConclusion(s))));
  });

  it('job ids stay stable across runs', () => {
    const a = runFromGithub(wr(1), [job('build', 'success')]);
    const b = runFromGithub(wr(2), [job('build', 'failure')]);
    expect(a.tests[0]!.id).toBe(b.tests[0]!.id);
  });

  it('parseRepo accepts URLs and rejects junk', () => {
    expect(parseRepo('https://github.com/vitest-dev/vitest.git')).toEqual({ owner: 'vitest-dev', name: 'vitest' });
    expect(parseRepo(' mrdoob/three.js/ ')).toEqual({ owner: 'mrdoob', name: 'three.js' });
    expect(() => parseRepo('not a repo')).toThrow(FeedError);
    expect(() => parseRepo('a/b/c')).toThrow(FeedError);
  });

  it('fetchGithubRuns walks runs → jobs and reports rate limits clearly', async () => {
    const calls: string[] = [];
    const fake: typeof fetch = async (url) => {
      calls.push(String(url));
      const body = String(url).includes('/jobs')
        ? { jobs: [job('test', 'success')] }
        : { workflow_runs: [wr(1), wr(2)] };
      return new Response(JSON.stringify(body), { status: 200 });
    };
    const runs = await fetchGithubRuns({ repo: 'o/r', fetchImpl: fake, runs: 2 });
    expect(runs).toHaveLength(2);
    expect(calls[0]).toContain('/repos/o/r/actions/runs?per_page=2&status=completed');
    expect(calls.filter((c) => c.includes('filter=all'))).toHaveLength(2);

    const noJobs: typeof fetch = async (url) =>
      new Response(JSON.stringify(String(url).includes('/jobs') ? { jobs: [] } : { workflow_runs: [wr(1)] }), { status: 200 });
    await expect(fetchGithubRuns({ repo: 'o/r', fetchImpl: noJobs })).rejects.toThrow(/no jobs/);

    const limited: typeof fetch = async () => new Response('{}', { status: 403 });
    await expect(fetchGithubRuns({ repo: 'o/r', fetchImpl: limited })).rejects.toThrow(/rate limit/);
  });
});
