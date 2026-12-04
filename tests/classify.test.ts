import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { classify, countFlips, flakiness } from '../src/domain/classify';
import { SPIRITS, type Outcome, type TestResult } from '../src/domain/types';
import { history, testResult } from './arbitraries';

const t = (outcome: Outcome, retries = 0): TestResult => ({
  id: 'x', name: 'x', suite: [], file: 'x.test.ts', outcome, durationMs: 1, retries, failureMessages: [],
});

describe('classify — examples', () => {
  it('a clean pass grows a plant', () => {
    expect(classify(t('passed'), ['passed', 'passed', 'passed'])).toBe('plant');
  });
  it('a fresh failure digs a tombstone', () => {
    expect(classify(t('failed'), ['passed', 'passed', 'failed'])).toBe('tombstone');
  });
  it('a fix after a failure is a plant, not a ghost', () => {
    expect(classify(t('passed'), ['failed', 'failed', 'passed'])).toBe('plant');
  });
  it('pass → fail → pass haunts as a ghost', () => {
    expect(classify(t('passed'), ['passed', 'failed', 'passed'])).toBe('ghost');
  });
  it('passing only after retries is a ghost', () => {
    expect(classify(t('passed', 2), ['passed'])).toBe('ghost');
  });
  it('a skipped test is dormant even if it was flaky', () => {
    expect(classify(t('skipped'), ['passed', 'failed', 'passed', 'skipped'])).toBe('dormant');
  });
  it('flips older than the flake window are forgiven', () => {
    const old: Outcome[] = ['passed', 'failed', 'passed', 'failed'];
    const recent: Outcome[] = Array(10).fill('passed');
    expect(classify(t('passed'), [...old, ...recent])).toBe('plant');
  });
});

describe('classify — properties', () => {
  it('always returns exactly one known spirit', () => {
    fc.assert(fc.property(testResult(), history, (r, h) => SPIRITS.includes(classify(r, h))));
  });

  it('skipped latest ⇒ dormant, regardless of history', () => {
    fc.assert(fc.property(testResult(fc.constant('skipped')), history, (r, h) => classify(r, h) === 'dormant'));
  });

  it('a test with an all-pass history and no retries is always a plant', () => {
    fc.assert(
      fc.property(fc.array(fc.constant<Outcome>('passed'), { maxLength: 15 }), (h) => classify(t('passed'), [...h, 'passed']) === 'plant'),
    );
  });

  it('a failing test is a tombstone or a ghost — never a plant or dormant', () => {
    fc.assert(
      fc.property(testResult(fc.constant('failed')), history, (r, h) => ['tombstone', 'ghost'].includes(classify(r, h))),
    );
  });

  it('skipped / missing entries never change the verdict (inside the window)', () => {
    const short = fc.array(fc.option(fc.constantFrom<Outcome>('passed', 'failed', 'skipped'), { nil: undefined }), { maxLength: 8 });
    fc.assert(
      fc.property(testResult(), short, fc.nat(8), (r, h, at) => {
        const noisy = [...h];
        noisy.splice(Math.min(at, noisy.length), 0, 'skipped', undefined);
        return classify(r, noisy) === classify(r, h);
      }),
    );
  });

  it('flakiness is within [0, 1], and zero for a single break or fix', () => {
    fc.assert(
      fc.property(history, (h) => {
        const f = flakiness(h);
        return f >= 0 && f <= 1;
      }),
    );
    fc.assert(
      fc.property(fc.nat(8), fc.nat(8), (a, b) => flakiness([...Array(a).fill('passed'), ...Array(b).fill('failed')]) === 0),
    );
  });

  it('flakiness is positive exactly when the verdict window shows ≥ 2 flips', () => {
    fc.assert(fc.property(history, (h) => (flakiness(h) > 0) === (countFlips(h) >= 2)));
  });

  it('countFlips is symmetric under reversing the history', () => {
    fc.assert(fc.property(history, (h) => countFlips(h) === countFlips([...h].reverse())));
  });
});
