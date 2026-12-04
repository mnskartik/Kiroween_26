import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FeedError, mapStatus, parseAnyReport, parseVitestReport, relativise, safeUrl, sanitizeRun, stripAnsi } from '../src/domain/vitest';

const report = {
  startTime: 1_730_000_000_000,
  success: false,
  testResults: [
    {
      name: '/home/ci/work/app/src/math.test.ts',
      status: 'failed',
      assertionResults: [
        { ancestorTitles: ['math'], title: 'adds', status: 'passed', duration: 3, failureMessages: [] },
        { ancestorTitles: ['math'], title: 'divides', status: 'failed', duration: 7, failureMessages: ['\u001b[31mexpected 1 to be 2\u001b[39m'] },
        { ancestorTitles: [], title: 'later', status: 'todo', duration: null, failureMessages: null },
      ],
    },
    { name: '/home/ci/work/app/src/broken.test.ts', status: 'failed', message: 'SyntaxError: Unexpected token', assertionResults: [] },
  ],
};

describe('parseVitestReport', () => {
  it('maps the built-in JSON reporter output', () => {
    const run = parseVitestReport(report);
    expect(run.tests.map((t) => [t.name, t.outcome])).toEqual([
      ['adds', 'passed'],
      ['divides', 'failed'],
      ['later', 'skipped'],
      ['(file failed to load)', 'failed'],
    ]);
    expect(run.tests[0]!.file).toBe('src/math.test.ts');
    expect(run.tests[1]!.failureMessages).toEqual(['expected 1 to be 2']);
    expect(run.startedAt).toBe(report.startTime);
  });

  it('rejects files that are not reports', () => {
    expect(() => parseAnyReport({ hello: 'world' })).toThrow(FeedError);
    expect(() => parseAnyReport(null)).toThrow(FeedError);
    expect(() => parseAnyReport({ format: 'crypt-ci/v1', runs: [] })).toThrow(FeedError);
  });

  it('accepts crypt-ci/v1 history files', () => {
    const run = parseVitestReport(report);
    const runs = parseAnyReport({ format: 'crypt-ci/v1', runs: [run, { ...run, id: 'b', startedAt: run.startedAt + 1 }] }, 'self');
    expect(runs).toHaveLength(2);
    expect(runs.every((r) => r.source === 'self')).toBe(true);
  });

  it('never throws on arbitrary assertion shapes, and keeps every assertion', () => {
    const assertion = fc.record({
      ancestorTitles: fc.option(fc.array(fc.string()), { nil: undefined }),
      title: fc.string(),
      status: fc.constantFrom('passed', 'failed', 'pending', 'skipped', 'todo', 'disabled', 'weird'),
      duration: fc.option(fc.double({ noNaN: false }), { nil: null }),
      failureMessages: fc.option(fc.array(fc.string()), { nil: null }),
      retryCount: fc.option(fc.integer({ min: -3, max: 5 }), { nil: undefined }),
    });
    fc.assert(
      fc.property(fc.array(fc.record({ name: fc.string(), assertionResults: fc.array(assertion, { maxLength: 6 }) }), { maxLength: 5 }), (files) => {
        const run = parseVitestReport({ testResults: files });
        const expected = files.reduce((n, f) => n + f.assertionResults.length, 0);
        return (
          run.tests.length === expected &&
          run.tests.every((t) => t.durationMs >= 0 && Number.isFinite(t.durationMs) && t.retries >= 0)
        );
      }),
    );
  });

  it('mapStatus only ever yields the three outcomes', () => {
    fc.assert(fc.property(fc.string(), (s) => ['passed', 'failed', 'skipped'].includes(mapStatus(s))));
  });

  it('relativise strips machine-specific prefixes', () => {
    expect(relativise('/Users/me/proj/tests/a.test.ts')).toBe('tests/a.test.ts');
    expect(relativise('C:\\work\\proj\\src\\b.test.ts')).toBe('src/b.test.ts');
    expect(relativise('x.test.ts')).toBe('x.test.ts');
  });

  it('stripAnsi is idempotent', () => {
    fc.assert(fc.property(fc.string(), (s) => stripAnsi(stripAnsi(s)) === stripAnsi(s)));
  });
});

describe('untrusted input hardening', () => {
  it('safeUrl only keeps http(s) links', () => {
    expect(safeUrl('https://github.com/o/r/actions/runs/1')).toBe('https://github.com/o/r/actions/runs/1');
    expect(safeUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeUrl('data:text/html,<b>x</b>')).toBeUndefined();
    expect(safeUrl('not a url')).toBeUndefined();
    expect(safeUrl(42)).toBeUndefined();
  });

  it('crypt-ci/v1 files are rebuilt field by field', () => {
    const [run] = parseAnyReport({
      format: 'crypt-ci/v1',
      runs: [
        {
          id: 'r1',
          startedAt: 1,
          url: 'javascript:alert(1)',
          tests: [
            { name: 'ok', file: 'a.ts', outcome: 'passed', durationMs: -5, retries: 'x', url: 'javascript:void 0' },
            { name: 7, outcome: 'weird', failureMessages: 'nope' },
            null,
          ],
        },
        { id: 'no-tests', startedAt: 2 },
        { id: 'bad-time', startedAt: 'yesterday', tests: [] },
      ],
    });
    expect(run!.url).toBeUndefined();
    expect(run!.tests).toHaveLength(2);
    expect(run!.tests[0]).toMatchObject({ durationMs: 0, retries: 0, url: undefined, failureMessages: [] });
    expect(run!.tests[1]).toMatchObject({ name: '7', file: 'unknown', outcome: 'skipped', failureMessages: [] });
  });

  it('sanitizeRun output is always well-typed, whatever the input', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const r = sanitizeRun(raw, 'vitest');
        if (r === null) return true;
        return (
          typeof r.id === 'string' &&
          Number.isFinite(r.startedAt) &&
          r.tests.every(
            (t) =>
              typeof t.id === 'string' &&
              ['passed', 'failed', 'skipped'].includes(t.outcome) &&
              t.durationMs >= 0 &&
              t.retries >= 0 &&
              Array.isArray(t.failureMessages) &&
              (t.url === undefined || /^https?:/.test(t.url)),
          )
        );
      }),
    );
  });
});
