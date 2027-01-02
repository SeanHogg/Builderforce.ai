// @vitest-environment jsdom
/** regression: /create opened with All sessions over the World, on a phone over nearly all of it. */
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';

const seen = vi.hoisted(() => ({ props: undefined as unknown }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  AgentWorldSurface: (props: AgentWorldSurfaceProps) => { seen.props = props; return null; },
}));

import { installPhoneViewport } from '@/test/phoneViewport';
import { CanvasWorldSurface } from './CanvasWorldSurface';

const shown = () => seen.props as AgentWorldSurfaceProps;

it.each([1440, 360])('regression: nothing is open on arrival, at %s px', (width) => {
  const screen = installPhoneViewport(width);
  try {
    render(<CanvasWorldSurface projectId={null} library={<p>library</p>} />);
    expect(shown().tabPanels?.sessions).toBeTruthy();
    expect(shown().focusTab).toBeUndefined();
    expect(shown().initiallyOpen).toBe(false);
  } finally { screen.restore(); }
});

it('regression: the bar opens the World\'s own panel on the tab it names', () => {
  render(<CanvasWorldSurface projectId={null} library={<p>library</p>} agentsRequest={{ tab: 'map', nonce: 1 }} />);
  expect(shown().focusTab).toEqual({ tab: 'map', nonce: 1 });
});
