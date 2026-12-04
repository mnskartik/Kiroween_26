/**
 * Crypt CI reporter for Vitest ≥ 3.
 *
 *   vitest run --reporter=default --reporter=./reporters/crypt-reporter.ts
 *
 * Writes public/crypt-results.json — a rolling history (last 20 runs) in the
 * `crypt-ci/v1` format. Unlike the built-in JSON reporter it records each test's
 * retryCount, so tests that only pass on retry rise as ghosts. During `npm run dev`
 * the Vite plugin pushes every new file to the browser live.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Reporter, TestModule } from 'vitest/node';
import type { Run, TestResult } from '../src/domain/types';
import { relativise, stripAnsi, testId } from '../src/domain/vitest';

const OUT = resolve(process.env.CRYPT_OUT ?? 'public/crypt-results.json');
const KEEP = Number(process.env.CRYPT_KEEP ?? 20);

export default class CryptReporter implements Reporter {
  private startedAt = Date.now();

  onTestRunStart() {
    this.startedAt = Date.now();
  }

  onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
    const tests: TestResult[] = [];
    for (const mod of testModules) {
      const file = relativise(mod.relativeModuleId ?? mod.moduleId);
      const errors = mod.errors();
      if (mod.state() === 'failed' && errors.length && ![...mod.children.allTests()].length) {
        // The file crashed before collecting any test (syntax error, bad import): bury the file itself.
        tests.push({
          id: testId(file, [], '(file failed to load)'),
          name: '(file failed to load)',
          suite: [],
          file,
          outcome: 'failed',
          durationMs: 0,
          retries: 0,
          failureMessages: errors.map((e) => stripAnsi(String(e.message ?? e))).slice(0, 3),
        });
        continue;
      }
      for (const tc of mod.children.allTests()) {
        const result = tc.result();
        const diag = tc.diagnostic();
        const suite: string[] = [];
        for (let p = tc.parent; p.type === 'suite'; p = p.parent) suite.unshift(p.name);
        tests.push({
          id: testId(file, suite, tc.name),
          name: tc.name,
          suite,
          file,
          outcome: result.state === 'passed' ? 'passed' : result.state === 'failed' ? 'failed' : 'skipped',
          durationMs: Math.round(diag?.duration ?? 0),
          retries: diag?.retryCount ?? 0,
          failureMessages:
            result.state === 'failed' ? result.errors.map((e) => stripAnsi(String(e.message ?? e))).slice(0, 3) : [],
        });
      }
    }

    const run: Run = {
      id: `self-${this.startedAt}`,
      source: 'self',
      label: `Local run · ${new Date(this.startedAt).toISOString().replace('T', ' ').slice(0, 16)}`,
      startedAt: this.startedAt,
      tests,
      branch: process.env.GITHUB_REF_NAME ?? process.env.VERCEL_GIT_COMMIT_REF,
      commit: (process.env.GITHUB_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA)?.slice(0, 7),
    };
    if (process.env.VERCEL) {
      run.label = `Vercel build · ${process.env.VERCEL_GIT_COMMIT_MESSAGE?.split('\n')[0]?.slice(0, 60) || run.commit || 'deploy'}`;
    }
    if (process.env.GITHUB_RUN_ID) {
      run.label = `CI run #${process.env.GITHUB_RUN_NUMBER ?? process.env.GITHUB_RUN_ID}`;
      run.url = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;
    }

    let runs: Run[] = [];
    if (existsSync(OUT)) {
      try {
        const prev = JSON.parse(readFileSync(OUT, 'utf8'));
        if (prev?.format === 'crypt-ci/v1' && Array.isArray(prev.runs)) runs = prev.runs;
      } catch {
        /* corrupt history — start fresh */
      }
    }
    runs = [...runs, run].slice(-KEEP);

    mkdirSync(dirname(OUT), { recursive: true });
    const tmp = `${OUT}.tmp`;
    writeFileSync(tmp, JSON.stringify({ format: 'crypt-ci/v1', runs }, null, 0));
    renameSync(tmp, OUT); // atomic swap so the live watcher never reads half a file
    const dead = tests.filter((t) => t.outcome === 'failed').length;
    const ghosts = tests.filter((t) => t.outcome === 'passed' && t.retries > 0).length;
    console.log(`\n🪦 Crypt CI: ${tests.length} graves tended (${dead} tombstones, ${ghosts} ghosts) → ${OUT}`);
  }
}
