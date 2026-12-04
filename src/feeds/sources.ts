import type { Run } from '../domain/types';
import { FeedError, parseAnyReport } from '../domain/vitest';
import { fetchGithubRuns, type GithubFeedOptions } from '../domain/github';
import { demoRuns } from './demo';

export { FeedError };

export const loadDemo = (): Run[] => demoRuns(12);

/** This repo's own test history, produced by `npm run test:crypt` and shipped with the build. */
export async function loadSelf(signal?: AbortSignal): Promise<Run[]> {
  const res = await fetch('./crypt-results.json', { cache: 'no-store', signal });
  if (!res.ok) throw new FeedError('No crypt-results.json yet — run `npm run test:crypt` first.');
  return parseAnyReport(await res.json(), 'self');
}

export async function loadFile(file: File): Promise<Run[]> {
  if (file.size > 25 * 1024 * 1024) throw new FeedError('That report is over 25 MB — too heavy to bury.');
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new FeedError('That file is not valid JSON.');
  }
  return parseAnyReport(json, 'vitest');
}

export const loadGithub = (o: GithubFeedOptions): Promise<Run[]> => fetchGithubRuns(o);
