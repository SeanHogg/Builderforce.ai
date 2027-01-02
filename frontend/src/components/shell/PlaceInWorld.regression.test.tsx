// @vitest-environment jsdom
/** regression: a page of the workbench in the World's left panel: its name, building and way out, the index beside it, and a page that is moved, never redrawn. */
import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';
import { NAV_GROUPS } from '@/lib/navGroups';
import { PlaceOverWorldProvider, useOpenPlaceView } from '@/lib/canvas/placeOverWorld';
import { ReferenceChromeProvider, usePublishReferenceChrome, usePublishReferenceSelect, useReferenceRailActive } from '@/lib/referenceChrome';

const state = vi.hoisted(() => ({ pathname: '/projects', push: vi.fn(), visited: vi.fn() }));
vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: state.push }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS }));
vi.mock('@/lib/canvas/worldTown', () => ({ visitOpened: state.visited }));
vi.mock('./usePanelStageSwitcher', () => ({ usePanelStageSwitcher: () => undefined }));
vi.mock('./ShellIndex', () => ({ ShellIndex: () => <nav aria-label="sections" /> }));

const { PlaceInWorld } = await import('./PlaceInWorld');

/** The World's panel, as far as the page knows it. */
function Panel({ drawn }: { drawn: boolean }) {
  const view = useOpenPlaceView();
  if (!view) return null;
  return (
    <section aria-label={view.title} data-testid="panel" data-key={view.key} data-place={view.place}>
      <button type="button" onClick={view.onClose}>close</button>
      {view.full && <button type="button" aria-pressed={view.full.on} onClick={view.full.toggle}>width</button>}
      {drawn && <div data-testid="slot" ref={view.pageSlot} />}
    </section>
  );
}
const shell = (children: ReactNode, { world = '/create', drawn = true } = {}) => (
  <PlaceOverWorldProvider over><ReferenceChromeProvider>
    <Panel drawn={drawn} />
    <PlaceInWorld world={world}>{children}</PlaceInWorld>
  </ReferenceChromeProvider></PlaceOverWorldProvider>
);

let viewport: PhoneViewportHandle;
beforeEach(() => {
  localStorage.clear();
  state.pathname = '/projects';
  state.push.mockClear();
  state.visited.mockClear();
  viewport = installMatchMedia(1400);
  return () => viewport.restore();
});

describe('the place', () => {
  it.each([
    ['/projects', 'projects', 'nav.group.projects'],
    ['/insights/delivery', 'insights.delivery', 'nav.tab.delivery'],
    ['/apps/insights', 'app:insights', 'apps.insights.name'],
  ])('regression: %s is building %s and is flown to', (pathname, building, title) => {
    state.pathname = pathname;
    render(shell(<p>page</p>));
    expect(screen.getByTestId('panel')).toHaveAttribute('data-place', building);
    expect(screen.getByTestId('panel')).toHaveAccessibleName(title);
    expect(state.visited).toHaveBeenCalledExactlyOnceWith(building);
  });

  it('regression: a page that stands in no town names itself, and nothing is flown to', () => {
    state.pathname = '/soc2';
    render(shell(<p>page</p>));
    expect(screen.getByTestId('panel')).not.toHaveAttribute('data-place');
    expect(screen.getByTestId('panel')).toHaveAccessibleName('marketingNav.dest.soc2.title');
    expect(state.visited).not.toHaveBeenCalled();
  });

  it('regression: closes to the World it is open over, by its address', () => {
    render(shell(<p>page</p>, { world: '/create/b1' }));
    fireEvent.click(screen.getByText('close'));
    expect(state.push.mock.calls).toEqual([['/create/b1']]);
  });

  it('regression: takes the full width and keeps that for the next visit; on a phone there is no choice', () => {
    const { unmount } = render(shell(<p>page</p>));
    expect(screen.getByText('width')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByText('width'));
    expect(screen.getByText('width')).toHaveAttribute('aria-pressed', 'true');
    unmount();
    const again = render(shell(<p>page</p>));
    expect(screen.getByText('width')).toHaveAttribute('aria-pressed', 'true');
    again.unmount();
    viewport.setWidth(360);
    render(shell(<p>page</p>));
    expect(screen.queryByText('width')).toBeNull();
  });
});

describe('the page', () => {
  it('regression: stands by itself until the World has a place for it, then is moved there as it is, and back', () => {
    const mounts = vi.fn();
    function Page() { useEffect(() => { mounts(); }, []); return <input aria-label="a draft" />; }
    const { rerender } = render(shell(<Page />, { drawn: false }));
    const draft = screen.getByLabelText<HTMLInputElement>('a draft');
    expect(screen.getByTestId('place-page-base')).toContainElement(draft);
    fireEvent.change(draft, { target: { value: 'half a thought' } });
    draft.focus();
    rerender(shell(<Page />, { drawn: true }));
    expect(screen.getByTestId('slot')).toContainElement(draft);
    expect(draft).toHaveFocus();
    rerender(shell(<Page />, { drawn: false }));
    expect(screen.getByTestId('place-page-base')).toContainElement(draft);
    expect([draft.value, mounts.mock.calls.length]).toEqual(['half a thought', 1]);
  });

  it('regression: has its section rows above it', () => {
    render(shell(<p>page</p>));
    expect(screen.getByRole('navigation', { name: 'sections' }).compareDocumentPosition(screen.getByText('page'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

/** A reference page whose sections are TABS: it publishes a selector, not anchors. */
function TabbedPage({ onSelect }: { onSelect: (id: string) => void }) {
  usePublishReferenceChrome({ title: 'Embedded', sections: [{ id: 'features', label: 'Capabilities' }, { id: 'install', label: 'Install' }], activeId: 'features' });
  usePublishReferenceSelect(onSelect);
  return useReferenceRailActive() ? <p>body only</p> : <nav aria-label="inline tabs" />;
}
/** A reference page whose sections are anchors on one long page. */
function AnchoredPage() {
  usePublishReferenceChrome({ title: 'SOC 2', sections: [{ id: 'report', label: 'Report' }, { id: 'criteria', label: 'Criteria' }] });
  return <span data-testid="claimed">{String(useReferenceRailActive())}</span>;
}

describe('the index beside the page', () => {
  it('regression: chooses a view where the page publishes a selector, marks it, and never navigates', () => {
    const onSelect = vi.fn();
    render(shell(<TabbedPage onSelect={onSelect} />));
    expect(screen.getByTestId('panel')).toHaveAccessibleName('Embedded');
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(onSelect).toHaveBeenCalledWith('install');
    expect(screen.getByRole('button', { name: 'Capabilities' })).toHaveAttribute('aria-current', 'true');
    expect(state.push).not.toHaveBeenCalled();
  });

  it('regression: stands for the page\'s own tabs, which the page alone still draws', () => {
    const onSelect = vi.fn();
    const { unmount } = render(shell(<TabbedPage onSelect={onSelect} />));
    expect(screen.queryByRole('navigation', { name: 'inline tabs' })).toBeNull();
    expect(screen.getByText('body only')).toBeInTheDocument();
    unmount();
    render(<ReferenceChromeProvider><TabbedPage onSelect={onSelect} /></ReferenceChromeProvider>);
    expect(screen.getByRole('navigation', { name: 'inline tabs' })).toBeInTheDocument();
  });

  it('regression: is a list of anchors where the page publishes no selector, and stands for nothing in it', () => {
    render(shell(<AnchoredPage />));
    expect(screen.getByRole('link', { name: 'Criteria' })).toHaveAttribute('href', '#criteria');
    expect(screen.queryByRole('button', { name: 'Criteria' })).toBeNull();
    expect(screen.getByTestId('claimed')).toHaveTextContent('false');
  });
});
