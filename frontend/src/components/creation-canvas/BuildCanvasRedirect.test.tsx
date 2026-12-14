import { render, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { fetchProject } from '@/lib/api';
import { ensureIdeProjectForStorage } from '@/lib/ideProjectsApi';
import { brain, creationSessionsApi } from '@/lib/builderforceApi';
import { legacyCreationHref } from '@/lib/canvas/legacyCreationRoute';
import { BuildCanvasRedirect } from './BuildCanvasRedirect';

const navigation = vi.hoisted(() => ({
  router: { replace: vi.fn() },
  search: '',
}));

vi.mock('next/navigation', () => ({
  useRouter: () => navigation.router,
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock('@/lib/api', () => ({ fetchProject: vi.fn() }));
vi.mock('@/lib/ideProjectsApi', () => ({ ensureIdeProjectForStorage: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { openIdeProject: vi.fn(), openResource: vi.fn() }, brain: { getChat: vi.fn(), listTicketChats: vi.fn(), linkChatTicket: vi.fn(), createChat: vi.fn() } }));

it('keeps resolving the same build when activity attribution is removed', async () => {
  vi.mocked(fetchProject).mockReturnValue(new Promise(() => {}));
  navigation.search = new URL(legacyCreationHref('/create/build/4?prompt=hello', '/ide'), 'https://example.com').search;
  const view = render(<BuildCanvasRedirect projectRef="4" />);

  navigation.search = '?prompt=hello';
  view.rerender(<BuildCanvasRedirect projectRef="4" />);
  expect(fetchProject).toHaveBeenCalledExactlyOnceWith('4');

  navigation.search = '?chat=8';
  view.rerender(<BuildCanvasRedirect projectRef="4" />);
  await waitFor(() => expect(fetchProject).toHaveBeenCalledTimes(2));
});

it('opens the requested reading at the canonical board address', async () => {
  navigation.router.replace.mockClear();
  navigation.search = '';
  vi.mocked(fetchProject).mockResolvedValue({ id: 4 } as never);
  vi.mocked(ensureIdeProjectForStorage).mockResolvedValue({ id: 9 } as never);
  vi.mocked(creationSessionsApi.openIdeProject).mockResolvedValue({ sessionId: 's1', objectId: null } as never);
  render(<BuildCanvasRedirect projectRef="4" defaultReading="code" />);
  await waitFor(() => expect(navigation.router.replace).toHaveBeenCalled());
  expect(navigation.router.replace.mock.calls[0][0]).toBe('/create/s1?surface=app&reading=code');
});

it('hands an unresolved board to onUnresolved instead of leaving the page', async () => {
  navigation.router.replace.mockClear();
  navigation.search = '';
  vi.mocked(fetchProject).mockRejectedValue(new Error('nope'));
  const onUnresolved = vi.fn();
  render(<BuildCanvasRedirect projectRef="4" onUnresolved={onUnresolved} />);
  await waitFor(() => expect(onUnresolved).toHaveBeenCalledOnce());
  expect(navigation.router.replace).not.toHaveBeenCalled();
});

it('regression: a Studio ticket opens the matching project chat on Canvas', async () => {
  navigation.router.replace.mockClear();
  navigation.search = '?ticket=task:12';
  vi.mocked(fetchProject).mockResolvedValue({ id: 4 } as never);
  vi.mocked(brain.listTicketChats).mockResolvedValue([{ projectId: 7, chatId: 88 }, { projectId: 4, chatId: 21 }] as never);
  vi.mocked(creationSessionsApi.openResource).mockResolvedValue({ sessionId: 'board', objectId: 'chat-21' } as never);
  render(<BuildCanvasRedirect projectRef="4" defaultReading="code" />);
  await waitFor(() => expect(navigation.router.replace).toHaveBeenCalledOnce());
  expect(brain.linkChatTicket).toHaveBeenCalledWith(21, { kind: 'task', ref: '12', linkType: 'linked' });
  expect(creationSessionsApi.openResource).toHaveBeenCalledWith('chat', 21);
  expect(Object.fromEntries(new URL(navigation.router.replace.mock.calls[0][0], 'https://example.com').searchParams)).toMatchObject({ surface: 'chat', focus: 'chat-21' });
});

it('regression: a foreign project chat cannot change the ticket or open its board', async () => {
  vi.mocked(creationSessionsApi.openResource).mockClear();
  vi.mocked(brain.linkChatTicket).mockClear();
  navigation.search = '?chat=12&ticket=task:2';
  vi.mocked(fetchProject).mockResolvedValue({ id: 4 } as never);
  vi.mocked(brain.getChat).mockResolvedValue({ projectId: 17 } as never);
  const unresolved = vi.fn();
  render(<BuildCanvasRedirect projectRef="4" defaultReading="code" onUnresolved={unresolved} />);
  await waitFor(() => expect(unresolved).toHaveBeenCalledOnce());
  expect(creationSessionsApi.openResource).not.toHaveBeenCalled();
  expect(brain.linkChatTicket).not.toHaveBeenCalled();
});

it('regression: a publish prescription addresses the same app after redirect', async () => {
  navigation.router.replace.mockClear();
  navigation.search = '?panel=publish&prescription=rx-9';
  vi.mocked(fetchProject).mockResolvedValue({ id: 4 } as never);
  vi.mocked(ensureIdeProjectForStorage).mockResolvedValue({ id: 9 } as never);
  vi.mocked(creationSessionsApi.openIdeProject).mockResolvedValue({ sessionId: 's1', objectId: 'site' } as never);
  render(<BuildCanvasRedirect projectRef="4" defaultReading="code" />);
  await waitFor(() => expect(navigation.router.replace).toHaveBeenCalledOnce());
  expect(Object.fromEntries(new URL(navigation.router.replace.mock.calls[0][0], 'https://example.com').searchParams)).toMatchObject({ focus: 'site', surface: 'app', storageProject: '4', panel: 'publish', prescription: 'rx-9' });
});
