// @vitest-environment jsdom
/** regression: the World row leaves a board that is working without a question. Its work goes on, so nothing is lost by going. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { townVisited, useTownVisit, visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ pathname: '/create/abc', confirm: vi.fn(async () => false), push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: state.push, replace: state.push }),
}));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => state.confirm }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => ({ sessionId: 'abc', busy: true, works: () => true }) }));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS }));
vi.mock('./SessionRows', () => ({ SessionRows: () => null }));
vi.mock('./InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));
vi.mock('./AccountSeat', () => ({ AccountSeat: () => null }));

const { NavAreas } = await import('./NavAreas');
const { default: MobileBottomNav } = await import('../MobileBottomNav');

const owed = () => renderHook(() => useTownVisit(true)).result.current;

beforeEach(() => {
  state.confirm.mockClear();
  act(() => visitTown(null, ''));
  // Read outside `act`: a hook rendered inside one has no result until it ends.
  const { nonce } = owed()!;
  act(() => townVisited(nonce));
});

it.each([
  ['the rail', () => <NavAreas collapsed />],
  ['the phone\'s bar', () => <MobileBottomNav />],
])('regression: in %s it asks for the flight at once', (_name, menu) => {
  render(menu());
  expect(owed()).toBeUndefined();
  fireEvent.click(screen.getByTitle('nav.rail.world'));
  expect(owed()).toMatchObject({ town: null });
  expect(state.confirm).not.toHaveBeenCalled();
});
