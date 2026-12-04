import fc from 'fast-check';
import type { Outcome, Run, TestResult } from '../src/domain/types';
import { testId } from '../src/domain/vitest';

export const outcome = fc.constantFrom<Outcome>('passed', 'failed', 'skipped');
export const history = fc.array(fc.option(outcome, { nil: undefined }), { maxLength: 20 });

export const testResult = (o?: fc.Arbitrary<Outcome>): fc.Arbitrary<TestResult> =>
  fc
    .record({
      file: fc.constantFrom('a.test.ts', 'b.test.ts', 'src/c.test.ts', 'e2e/d.spec.ts'),
      suite: fc.array(fc.string({ minLength: 1, maxLength: 6 }), { maxLength: 2 }),
      name: fc.string({ minLength: 1, maxLength: 12 }),
      outcome: o ?? outcome,
      durationMs: fc.nat(10_000),
      retries: fc.nat(3),
    })
    .map((r) => ({ ...r, id: testId(r.file, r.suite, r.name), failureMessages: [] }));

export const run = (i: number): fc.Arbitrary<Run> =>
  fc.array(testResult(), { maxLength: 25 }).map((tests) => ({
    id: `run-${i}`,
    source: 'demo' as const,
    label: `Run ${i}`,
    startedAt: 1_700_000_000_000 + i * 1000,
    tests,
  }));

export const runs = fc.integer({ min: 0, max: 8 }).chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => run(i))));
