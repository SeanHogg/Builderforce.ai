import { describe, expect, it } from 'vitest';
import { createMemoryLocalFirstStore, newLocalRecord, type LocalRecord } from '@builderforce/local-first';
import { scanChatMessages, scanChatUsage, type MessageValue } from './records';
import type { RunUsageValue } from './usageLedger';
import type { BrainMessage } from '../types';

const DEVICE = 'device-a';

const message = (id: string, chatId: number, device = DEVICE): LocalRecord<MessageValue> =>
  newLocalRecord<MessageValue>({
    id, entityType: 'message', deviceId: device,
    payload: { clientId: id, chatId, chatClientId: `chat-${chatId}`, eventKey: id, message: { role: 'user', content: id } as BrainMessage },
  });

const usage = (id: string, clientChatId: string, device = DEVICE): LocalRecord<RunUsageValue> =>
  newLocalRecord<RunUsageValue>({
    id, entityType: 'usage', deviceId: device,
    payload: {
      clientEventId: id, clientChatId, runKey: 1, model: 'm', route: 'gateway',
      promptTokens: 1, completionTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0, at: '2026-12-01T00:00:00.000Z',
    },
  });

describe('liveByChatScanner (scanChatMessages / scanChatUsage)', () => {
  it('regression: both scanners visit only this chat\'s live rows written on this device', async () => {
    const store = createMemoryLocalFirstStore();
    await store.transact(async (tx) => {
      await tx.put(message('m-live', 1));
      await tx.put(message('m-other-chat', 2));
      await tx.put(message('m-foreign', 1, 'device-b'));
      await tx.put({ ...message('m-deleted', 1), deletedAt: '2026-12-01T00:00:00.000Z' });
      await tx.put(usage('u-live', 'c1'));
      await tx.put(usage('u-other-chat', 'c2'));
      await tx.put(usage('u-foreign', 'c1', 'device-b'));
      await tx.put({ ...usage('u-deleted', 'c1'), deletedAt: '2026-12-01T00:00:00.000Z' });
    });
    const seen = await store.read(async (tx) => {
      const messages: string[] = [];
      const usages: string[] = [];
      await scanChatMessages(tx, DEVICE, 1, (row) => { messages.push(row.id); });
      await scanChatUsage(tx, DEVICE, 'c1', (row) => { usages.push(row.id); });
      return { messages, usages };
    });
    expect(seen.messages).toEqual(['m-live']);
    expect(seen.usages).toEqual(['u-live']);
  });
});
