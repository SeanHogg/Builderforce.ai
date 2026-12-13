/**
 * The perf specs' shared Playwright fixtures: the module server (one per worker) and the
 * helper that opens a harness page and waits for it to be ready.
 */
import { test as base, type BrowserContext, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { startModuleServer, type ModuleServer } from './moduleServer';
import { relayDistDir, startLocalRelay, type LocalRelay } from './localRelay';
import { collectEnvironment } from './environment';
import { perfConfig, type PerfConfig } from './config';
import { writeAreaPart } from './report';
import type { AreaName, AreaResult, SubjectResult } from './result';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const QA_ROOT = resolve(HERE, '../../..');
/** The agentic checkout: the repo, its sibling packages and every pnpm store the links point into. */
const DEFAULT_ROOT = resolve(QA_ROOT, '../..');
/** Where the page modules find packages the app itself uses (`frontend` is the host that bundles them). */
const FRONTEND = resolve(QA_ROOT, '../frontend');

export type HarnessPage = 'inference' | 'webcontainer' | 'knowledge';

export const test = base.extend<{ config: PerfConfig }, { harness: ModuleServer; localRelay: LocalRelay | undefined }>({
  /** BF_PERF_LOCAL_RELAY=1: a local https relay framable by the harness (the deployed one only allows builderforce.ai). */
  localRelay: [
    async ({ harness }, use) => {
      if (process.env.BF_PERF_LOCAL_RELAY !== '1') return use(undefined);
      const relay = await startLocalRelay(relayDistDir(HERE), harness.origin);
      await use(relay);
      await relay.close();
    },
    { scope: 'worker' },
  ],
  harness: [
    async ({}, use) => {
      const server = await startModuleServer({
        pagesDir: resolve(HERE, '../pages'),
        roots: [process.env.BF_PERF_ROOT ?? DEFAULT_ROOT],
        alsoLookIn: [FRONTEND],
        sourcePackages: { '@builderforce/code/hash': resolve(QA_ROOT, '../packages/code/src/hash/fnv.ts') },
      });
      await use(server);
      await server.close();
    },
    { scope: 'worker' },
  ],
  config: async ({ localRelay }, use) => {
    const config = perfConfig();
    await use(localRelay ? { ...config, relayUrl: localRelay.relayUrl } : config);
  },
});

export { expect } from '@playwright/test';

export interface OpenedPage {
  page: Page;
  /** Set when the page module failed to load (an unresolved import, a thrown top level). */
  loadError?: string;
}

/** Open `name` in a new page of `context`; resolves when the page set `window.perfReady`, or reports why not. */
export async function openPerfPage(context: BrowserContext, harness: ModuleServer, name: HarnessPage, timeoutMs = 60_000): Promise<OpenedPage> {
  const page = await context.newPage();
  await page.goto(`${harness.origin}/page/${name}`);
  try {
    await page.waitForFunction(
      () => (window as unknown as { perfReady?: boolean; perfError?: string }).perfReady === true
        || (window as unknown as { perfError?: string }).perfError !== undefined,
      undefined,
      { timeout: timeoutMs },
    );
  } catch {
    return { page, loadError: `harness page "${name}" did not become ready within ${timeoutMs} ms` };
  }
  const loadError = await page.evaluate(() => (window as unknown as { perfError?: string }).perfError);
  return loadError === undefined ? { page } : { page, loadError };
}

/** Build the area record (environment read from `page`) and write it as this run's part. */
export async function recordArea(area: AreaName, page: Page, config: PerfConfig, subjects: SubjectResult[], startedAt: string): Promise<AreaResult> {
  const environment = await collectEnvironment(page, page.context().browser()!, config);
  const result: AreaResult = { area, startedAt, environment, subjects };
  writeAreaPart(result);
  return result;
}
