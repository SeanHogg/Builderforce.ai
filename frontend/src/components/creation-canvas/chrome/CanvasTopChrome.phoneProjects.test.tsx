import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TestTopChrome } from '../testing/topChrome';
import { useWorldProjectSitesSink } from './worldHeaderTools';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('next/navigation', () => ({ usePathname: () => '/create/abc', useSearchParams: () => new URLSearchParams(''), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: vi.fn() }) }));

const selectRoot = vi.fn();

/** Stands in for the World: it publishes its sites the way `usePublishProjectSites` does. */
function FakeWorldSites() {
  const sink = useWorldProjectSitesSink();
  useEffect(() => {
    sink?.({ heading: 'Sites in this project', sites: [{ rootId: 'r1', title: 'shop' }], current: 'r1', selectRoot });
    return () => sink?.(null);
  }, [sink]);
  return null;
}

const pickerName = 'Switch app (current: All projects)';

describe('CanvasTopChrome — the ONE project menu, on a phone too', () => {
  it('regression: the project menu is the header\'s first part and lists sites, Share and Back', () => {
    const onShare = vi.fn();
    const onExit = vi.fn();
    render(<TestTopChrome worldTools title="Shop" onShare={onShare} onExitToLibrary={onExit}><FakeWorldSites /></TestTopChrome>);
    const header = screen.getByTestId('agent-world-header');
    const trigger = within(header).getByRole('button', { name: pickerName });
    expect(header.querySelector('[data-header-part]')).toContainElement(trigger);
    // ONE picker at every width.
    expect(screen.getAllByRole('button', { name: pickerName })).toHaveLength(1);
    // By name at every width, and cut where it does not fit (`.lbl`).
    expect(within(trigger).getByText('All projects')).toHaveClass('lbl');
    // regression: with no project chosen it does not say the session's name, which stands where you are.
    expect(trigger).not.toHaveTextContent('Shop');
    fireEvent.click(trigger);
    const menu = screen.getByRole('dialog', { name: pickerName });
    expect(within(within(menu).getByTestId('project-switcher-sites')).getByRole('button', { name: 'shop' })).toBeInTheDocument();
    fireEvent.click(within(menu).getByTestId('project-switcher-share'));
    expect(onShare).toHaveBeenCalledTimes(1);
    fireEvent.click(trigger);
    fireEvent.click(within(screen.getByRole('dialog', { name: pickerName })).getByRole('button', { name: 'Back to your library' }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('regression: off the World the same menu stands, with no sites and no Share that cannot be used', () => {
    render(<TestTopChrome surface="page" title="Shop" />);
    fireEvent.click(screen.getByRole('button', { name: pickerName }));
    const menu = within(screen.getByRole('dialog', { name: pickerName }));
    expect(menu.queryByTestId('project-switcher-sites')).toBeNull();
    expect(menu.queryByTestId('project-switcher-share')).toBeNull();
    expect(menu.queryByRole('button', { name: 'Back to your library' })).toBeNull();
  });
});
