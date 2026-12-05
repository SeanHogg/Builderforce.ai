import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const routing = vi.hoisted(() => ({ params: new URLSearchParams(), pushed: [] as string[] }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/blog/brief/library',
  useSearchParams: () => routing.params,
  useRouter: () => ({
    push: (href: string) => { routing.pushed.push(href); },
    replace: (href: string) => { routing.pushed.push(href); },
  }),
}));

const api = vi.hoisted(() => ({ searchBriefLibrary: vi.fn() }));
vi.mock('@/lib/aiBriefApi', () => api);

import BriefLibrary from './BriefLibrary';

describe('BriefLibrary URL sync', () => {
  beforeEach(() => {
    routing.params = new URLSearchParams();
    routing.pushed = [];
    api.searchBriefLibrary.mockReset();
    api.searchBriefLibrary.mockResolvedValue({ items: [], nextCursor: null });
  });

  it('searches with the filters read from the URL', async () => {
    routing.params = new URLSearchParams('q=wasm&category=agentic-ai');
    render(<BriefLibrary />);
    await waitFor(() =>
      expect(api.searchBriefLibrary).toHaveBeenCalledWith(expect.objectContaining({ q: 'wasm', category: 'agentic-ai' })),
    );
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('wasm');
  });

  it('writes the category to the URL, keeping the query', async () => {
    routing.params = new URLSearchParams('q=wasm');
    render(<BriefLibrary />);
    fireEvent.click(screen.getByText('aiBrief.category.ai-security'));
    expect(routing.pushed.at(-1)).toBe('/blog/brief/library?q=wasm&category=ai-security');
  });

  it('writes typed text to the URL after the debounce', async () => {
    render(<BriefLibrary />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'local llm' } });
    await waitFor(() => expect(routing.pushed.at(-1)).toBe('/blog/brief/library?q=local+llm'));
  });

  it('shows the empty state with a clear action when nothing matches', async () => {
    routing.params = new URLSearchParams('q=zzz');
    render(<BriefLibrary />);
    fireEvent.click(await screen.findByText('aiBrief.library.clear'));
    expect(routing.pushed.at(-1)).toBe('/blog/brief/library');
  });

  it('regression: an unfiltered empty library says it fills as issues publish, with no clear action', async () => {
    render(<BriefLibrary />);
    expect(await screen.findByText('aiBrief.library.freshTitle')).toBeTruthy();
    expect(screen.getByText('aiBrief.library.freshDescription')).toBeTruthy();
    expect(screen.queryByText('aiBrief.library.clear')).toBeNull();
  });
});
