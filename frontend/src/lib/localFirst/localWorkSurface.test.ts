// @vitest-environment jsdom
import { chatTicketLinkId, destinationKey, type JournalEvent } from '@builderforce/local-first';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { canSyncDeviceWork, createDeviceTicketWithChat, readDeviceWork, syncDeviceWork } from './localWorkSurface';
import { refreshWebPlatformPolicy, resetWebPlatformPolicyForTests } from './platformPolicy';
import { bootLocalWorkManagement } from './workManagementBoot';

afterEach(() => {
  window.localStorage.clear();
  resetWebPlatformPolicyForTests();
  vi.unstubAllGlobals();
});

it('reopens a ticket and its local chat after restart, then pushes their original ids after a grant', async () => {
  const requests: JournalEvent[][] = [];
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const { events } = JSON.parse(String(init.body)) as { events: JournalEvent[] };
    requests.push(events);
    return new Response(JSON.stringify({
      receipts: events.map((event, index) => ({
        eventId: event.eventId,
        serverId: String(index + 19),
        serverVersion: 1,
        receivedAt: '2026-11-28T12:00:00.000Z',
        status: 'accepted',
      })),
    }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  const options = { indexedDB, dbName: `device-work-${crypto.randomUUID()}`, deviceId: 'work-surface-device' };
  const first = await bootLocalWorkManagement(options);
  let ticketId: string;
  let chatId: string;
  try {
    const project = await first.work!.createProject({ name: 'Offline project' });
    const ticket = await createDeviceTicketWithChat({ ...first, store: first.store!, work: first.work! }, project, 'Offline ticket', 'Summaries unavailable');
    ticketId = ticket.id;
    chatId = ticket.payload.chatClientId!;
    expect(canSyncDeviceWork()).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    first.close();
  }

  const restarted = await bootLocalWorkManagement(options);
  try {
    const store = restarted.store!;
    const runtime = { ...restarted, store, work: restarted.work! };
    const linkId = chatTicketLinkId(chatId, ticketId);
    await expect(readDeviceWork(runtime)).resolves.toMatchObject({
      tickets: [{ ticket: { id: ticketId, payload: { chatClientId: chatId } }, status: 'pending' }],
    });
    await expect(store.read((tx) => tx.get('chat-ticket-link', linkId))).resolves.toMatchObject({
      payload: { chatClientId: chatId, ticketClientId: ticketId },
    });
    expect(fetch).not.toHaveBeenCalled();

    window.localStorage.setItem('bf_web_token', 'web-session');
    window.localStorage.setItem('bf_tenant_token', 'workspace-session');
    window.localStorage.setItem('bf_user', JSON.stringify({ id: 1 }));
    window.localStorage.setItem('bf_tenant', JSON.stringify({ id: 2 }));
    refreshWebPlatformPolicy();
    expect(fetch).not.toHaveBeenCalled();
    expect(canSyncDeviceWork()).toBe(true);
    await expect(syncDeviceWork(runtime)).resolves.toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.map((event) => event.entityType)).toEqual(['chat', 'project', 'ticket', 'chat-ticket-link']);
    expect(requests[0]?.every((event) => destinationKey(event.destination) === destinationKey(requests[0]![0]!.destination))).toBe(true);
    await expect(readDeviceWork(runtime)).resolves.toMatchObject({
      tickets: [{ ticket: { id: ticketId, payload: { chatClientId: chatId } }, status: 'synced' }],
    });
  } finally {
    restarted.close();
  }
}, 120_000);
