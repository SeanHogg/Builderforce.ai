import { expect, it, vi } from 'vitest';
import { defineRegistry, type PrefetchPort } from '@builderforce/prefetch';
import { SCAN_ROW, scanRunner } from '@builderforce/agent-tools/prefetch';
import { makeCell } from './runCell';
import { answerDeterministically } from './prefetchGate';
import type { BrainRunRequest } from './runTypes';

it.each(['vscode', 'onprem', 'cloud', 'web'] as const)('keeps /scan in the %s transcript and answers without a model', async surface => {
  const command = '/scan scope=repo rules=sync-io paths=src';
  const cell = makeCell();
  cell.transcript.push({ role: 'user', content: command });
  const port: PrefetchPort = {
    registry: defineRegistry([SCAN_ROW]),
    ports: { surface },
    executors: { scan: scanRunner(() => ({
      listFiles: async () => ({ ok: true, paths: ['src/file.ts'] }),
      readFile: async () => ({ ok: true, content: "const text = fs.readFileSync('a');" }),
    })) },
  };
  const sendMessages = vi.fn(async (_id: number, messages: { content: string }[]) => messages.map((m, i) => ({ ...m, id: i + 1 })));
  const req = { prefetch: port, persistence: { sendMessages } } as unknown as BrainRunRequest;
  expect((await answerDeterministically(1, cell, req, 'run-scan')).answered).toBe(true);
  expect(cell.transcript[0]).toMatchObject({ role: 'user', content: command });
  expect(sendMessages.mock.calls[0]?.[1][0]?.content).toContain('src/file.ts:1 sync-io');
  expect(cell.trace.find(e => e.label === 'scan')?.result).toMatchObject({ skippedLlm: true });
}, 60_000);
