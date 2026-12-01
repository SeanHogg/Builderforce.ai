import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

declare global {
  interface Window {
    commitAgentState(): Promise<void>;
    recoverAgentState(): Promise<{
      checkpoint: { step: number; safeToResume: boolean; state: unknown };
      transitions: string[];
      recall: Record<string, number>;
      repeatedRecoveries: number;
      weights: number[];
      contentAddresses: string[];
    }>;
  }
}

test('recovers the agent checkpoint, journal and offline model after renderer termination', async ({ page, context }) => {
  test.setTimeout(180_000);
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const app = await build({
    absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false, format: 'iife',
    define: { 'process.env.NODE_ENV': '"production"' },
    stdin: { resolveDir: root, contents: `
      import { recordOutcomeMemory, computeModelRecallBias } from './frontend/src/lib/modelRecallBias';
      import { openWebLocalFirstStore } from './frontend/src/lib/localFirst/store';
      import { recordRunStarted, recordRunCheckpoint, recoverInterruptedRuns } from './clients/vscode/src/run/runRecovery';
      import { createCacheStorageModelStore, LOCAL_MODEL_CACHE } from './packages/local-inference/src/modelStore/cacheStorageModelStore';
      import { downloadModel } from './packages/local-inference/src/modelStore/download';
      const runId = 'da075bf3-11df-43b1-ba70-77d95add667c';
      const weightsKey = new URL('/weights', location).href;
      const cache = createCacheStorageModelStore();
      window.commitAgentState = async () => {
        const { store, deviceId } = await openWebLocalFirstStore();
        await recordRunStarted(store, { deviceId }, { runId, chatId: 'recover' });
        await recordRunCheckpoint(store, { deviceId }, { runId, step: 3, safeToResume: true, state: { next: 'summarize' } });
        await recordOutcomeMemory({ id: runId, taskText: "summarize checkpoint", model: "recovered-local-model", score: 1 });
        await downloadModel(cache, weightsKey, { url: weightsKey, bytes: 6 });
      };
      window.recoverAgentState = async () => {
        const { store, deviceId } = await openWebLocalFirstStore();
        const [run] = await recoverInterruptedRuns(store, { deviceId });
        const journal = await store.read(tx => tx.pending());
        const model = await cache.open(weightsKey);
        const bytes = await new Response(model.stream).arrayBuffer();
        return {
          checkpoint: run.record.payload.checkpoint,
          recall: await computeModelRecallBias("summarize checkpoint"),
          transitions: journal.filter(e => e.clientEntityId === runId).map(e => e.payload.status),
          repeatedRecoveries: (await recoverInterruptedRuns(store, { deviceId })).length,
          weights: Array.from(new Uint8Array(bytes)),
          contentAddresses: (await (await caches.open(LOCAL_MODEL_CACHE + '-sha256')).keys()).map(k => k.url),
        };
      };
    ` },
  });
  const bytes = Buffer.from([0, 254, 1, 44, 3, 127]);
  let downloads = 0;
  const server = createServer((request, response) => {
    if (request.url === '/weights') {
      downloads++;
      response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': bytes.length }).end(bytes);
    } else {
      response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing test port');
    const origin = 'http://127.0.0.1:' + address.port;
    await page.goto(origin);
    await page.evaluate(app.outputFiles[0]!.text);
    await page.evaluate(() => window.commitAgentState());
    const devtools = await context.newCDPSession(page);
    const crashed = page.waitForEvent('crash');
    void devtools.send('Page.crash').catch(() => undefined);
    await crashed;
    await page.close();
    const replacement = await context.newPage();
    await replacement.goto(origin);
    await context.setOffline(true);
    await replacement.evaluate(app.outputFiles[0]!.text);
    expect(await replacement.evaluate(() => window.recoverAgentState())).toEqual({
      checkpoint: { step: 3, safeToResume: true, state: { next: 'summarize' } },
      recall: { 'recovered-local-model': 0.15 },
      transitions: ['running', 'interrupted'], repeatedRecoveries: 0, weights: [...bytes],
      contentAddresses: ['https://weights.builderforce.invalid/sha256/' + createHash('sha256').update(bytes).digest('hex')],
    });
    expect(downloads).toBe(1);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
