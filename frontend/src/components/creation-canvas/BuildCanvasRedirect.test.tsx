import { render, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { fetchProject } from '@/lib/api';
import { ensureIdeProjectForStorage } from '@/lib/ideProjectsApi';
import { creationSessionsApi } from '@/lib/builderforceApi';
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
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { openIdeProject: vi.fn() } }));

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

it('opens the board in the requested lens', async () => {
  navigation.router.replace.mockClear();
  navigation.search = '';
  vi.mocked(fetchProject).mockResolvedValue({ id: 4 } as never);
  vi.mocked(ensureIdeProjectForStorage).mockResolvedValue({ id: 9 } as never);
  vi.mocked(creationSessionsApi.openIdeProject).mockResolvedValue({ sessionId: 's1', objectId: null } as never);
  render(<BuildCanvasRedirect projectRef="4" lens="studio" />);
  await waitFor(() => expect(navigation.router.replace).toHaveBeenCalled());
  expect(navigation.router.replace.mock.calls[0][0]).toMatch(/^\/studio\//);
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
