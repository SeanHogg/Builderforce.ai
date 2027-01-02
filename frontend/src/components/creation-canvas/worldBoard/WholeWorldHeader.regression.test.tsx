// @vitest-environment jsdom
/** regression: the whole World has the World's own header, signed in or not, with nothing in it that acts on a board hidden behind the page. */
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { BoardHeaderAttention, BoardHeaderSlot } from '@/components/shell/BoardHeaderSlot';

const seen = vi.hoisted(() => ({ signedIn: true, workspace: true, wall: vi.fn(), open: false, setOpen: vi.fn(), members: [] as unknown[] }));

vi.mock('@/lib/AuthContext', () => {
  const member = { isAuthenticated: true, tenant: { id: 't' } }, guest = { isAuthenticated: false, tenant: null }, unplaced = { isAuthenticated: true, tenant: null };
  const auth = () => (!seen.signedIn ? guest : seen.workspace ? member : unplaced);
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/brain', () => ({ useOptionalBrainContext: () => ({ open: seen.open, setOpen: seen.setOpen }) }));
vi.mock('@/lib/team/useTeamRoster', () => ({ useTeamRoster: () => ({ members: seen.members, loading: false }) }));
vi.mock('@/lib/knowledge/useAgentWorldCopy', () => ({ useAgentWorldCopy: () => ({ brain: 'Brain', brainTitle: 'Talk to Brain' }) }));
vi.mock('@/components/TenantProjectSwitcher', () => ({ TenantProjectSwitcher: () => <div data-testid="workspace" /> }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [{ id: 'a', title: 'App A' }], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => true }) }));
vi.mock('@/lib/localFirst/useStudioSyncStatus', () => ({ useStudioSyncStatus: () => ({ state: 'idle', pending: 0 }) }));
vi.mock('@/components/RoleGate', () => ({ RoleGate: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/usePlanLimitWall', () => ({ usePlanLimitWall: () => ({ show: seen.wall }) }));
vi.mock('@/components/InviteTeamMembers', () => ({
  InviteTeamMembers: ({ tenantId, onPlanLimit }: { tenantId: string; onPlanLimit?: (error: unknown) => void }) => <p data-testid="invite" onClick={() => onPlanLimit?.('full')}>{tenantId}</p>,
}));
vi.mock('@/components/apps/CanvasAppPanel',() => ({ CanvasAppPanel: () => null }));

import { installPhoneViewport } from '@/test/phoneViewport';
import { WorldHeaderToolsProvider } from '../chrome/worldHeaderTools';
import { WholeWorldHeader } from './WholeWorldHeader';

const teammate = (id: string, name: string, role: string | null = null) => ({
  kind: 'human', id, name, role, availability: 'available', avatarUrl: null, seat: null, domain: null, alwaysOn: false, locked: false,
});

/** The shell, as far as this header needs it: it draws its workspace controls where the page's header says. */
function Shell() {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  return <BoardHeaderSlot.Provider value={setSlot}>
    {slot && createPortal(<p data-testid="shell-controls" />, slot)}
    <WorldHeaderToolsProvider><WholeWorldHeader /></WorldHeaderToolsProvider>
  </BoardHeaderSlot.Provider>;
}
const parts = () => [...screen.getByTestId('agent-world-header').querySelectorAll('[data-header-part]')].map((part) => part.getAttribute('data-header-part'));
const people = () => screen.getByRole('button', { name: 'team.barLabel' });

beforeEach(() => {
  Object.assign(seen, { signedIn: true, workspace: true, open: false, members: [] });
  seen.setOpen.mockReset();
  seen.wall.mockReset();
});
function openShare() {
  render(<Shell />);
  fireEvent.click(screen.getByRole('button', { name: 'creationCanvas.workspaceViews.topBar.share' }));
  return within(screen.getByTestId('whole-world-share'));
}

it.each([true, false])('regression: project, a phone\'s New, saved, people, Share and Brain stand in it, and Build is in the bar over the ground (signed in: %s)', (signedIn) => {
  seen.signedIn = signedIn;
  render(<Shell />);
  expect(parts()).toEqual(expect.arrayContaining(['project', 'new', 'saved', 'people', 'share', 'brain']));
  expect(parts()).toHaveLength(6);
  const order = parts();
  expect(order.indexOf('people')).toBeGreaterThan(order.indexOf('saved'));
  expect(order.indexOf('share')).toBeGreaterThan(order.indexOf('people'));
  expect(order.at(-1)).toBe('brain');
});

it('regression: signed out it says that this is a local preview, and signed in how the work stands with the server', () => {
  seen.signedIn = false;
  const { unmount } = render(<Shell />);
  expect(screen.getByText('creationCanvas.wholeWorld.localPreview')).toBeInTheDocument();
  unmount();
  seen.signedIn = true;
  render(<Shell />);
  expect(screen.queryByText('creationCanvas.wholeWorld.localPreview')).toBeNull();
  expect(screen.getByRole('status', { name: 'creationCanvas.sync.state.idle' })).toBeInTheDocument();
});

it('regression: Share copies the link of the World and invites to the workspace', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    const panel = openShare();
    expect(panel.getByTestId('invite')).toHaveTextContent('t');
    await act(async () => { fireEvent.click(panel.getByRole('button', { name: 'common.copyLink' })); });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/create`);
    expect(panel.getByRole('button', { name: 'common.copied' })).toBeInTheDocument();
  } finally { Reflect.deleteProperty(navigator, 'clipboard'); }
});

it('regression: where the link cannot be copied it stands there to be selected, and does not go away', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
  vi.useFakeTimers();
  try {
    const panel = openShare();
    await act(async () => { fireEvent.click(panel.getByRole('button', { name: 'common.copyLink' })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    const link = panel.getByRole('textbox', { name: 'creationCanvas.wholeWorld.linkLabel' });
    expect(link).toHaveValue(`${window.location.origin}/create`);
    expect(link).toHaveAttribute('readonly');
  } finally { vi.useRealTimers(); Reflect.deleteProperty(navigator, 'clipboard'); }
});

it('regression: an invitation past the plan\'s seats shows what the plan allows', () => {
  fireEvent.click(openShare().getByTestId('invite'));
  expect(seen.wall).toHaveBeenCalledWith('full');
});

it('regression: signed in without a workspace, Share offers to choose one, not to sign in', () => {
  seen.workspace = false;
  const panel = openShare();
  expect(panel.queryByTestId('invite')).toBeNull();
  expect(panel.queryByRole('button', { name: 'creationCanvas.wholeWorld.signIn' })).toBeNull();
  expect(panel.getByRole('link', { name: 'creationCanvas.wholeWorld.chooseWorkspace' })).toHaveAttribute('href', '/tenants');
});

it('regression: its project menu opens with no session marked as the one on screen, and has Share, which a phone\'s header has no room for', () => {
  seen.signedIn = false;
  const phone = installPhoneViewport(360);
  try {
    render(<Shell />);
    fireEvent.click(within(screen.getByTestId('project-menu')).getByRole('button'));
    expect(screen.getByRole('link', { name: 'App A' })).not.toHaveAttribute('aria-current');
    fireEvent.click(screen.getByTestId('project-switcher-share'));
    // Signed out, an invitation needs an account first.
    const panel = within(screen.getByTestId('whole-world-share'));
    expect(panel.queryByTestId('invite')).toBeNull();
    expect(panel.getByRole('button', { name: 'creationCanvas.wholeWorld.signIn' })).toBeInTheDocument();
  } finally { phone.restore(); }
});

it('regression: a guest has no workspace to choose in it', () => {
  seen.signedIn = false;
  render(<Shell />);
  fireEvent.click(within(screen.getByTestId('project-menu')).getByRole('button'));
  expect(screen.getByRole('link', { name: 'App A' })).toBeInTheDocument();
  expect(screen.queryByTestId('workspace')).toBeNull();
});

it('regression: behind the people are the whole team and the shell\'s workspace controls, only while it is open', () => {
  seen.members = [teammate('1', 'Ada', 'Designer'), teammate('2', 'Bob'), teammate('3', 'Cara'), teammate('4', 'Dan'), teammate('5', 'Eve')];
  render(<Shell />);
  expect(people()).toHaveTextContent('+2');
  expect(screen.queryByTestId('shell-controls')).toBeNull();
  fireEvent.click(people());
  const open = screen.getByTestId('whole-world-people');
  expect(within(open).getAllByRole('listitem')).toHaveLength(5);
  expect(within(open).getByText('Designer')).toBeInTheDocument();
  expect(within(open).getByTestId('shell-controls')).toBeInTheDocument();
  fireEvent.click(people());
  expect(screen.queryByTestId('shell-controls')).toBeNull();
});

it('regression: the people wear a dot, and say so, while a control behind them has something to say', () => {
  render(<BoardHeaderAttention.Provider value><Shell /></BoardHeaderAttention.Provider>);
  const button = screen.getByTestId('people-attention').closest('button');
  expect(button).toHaveAccessibleName(/peopleAttention/);
});

it('regression: Brain opens the chat and, pressed again, closes it', () => {
  const view = render(<Shell />);
  const brain = () => screen.getByTestId('agent-world-brain');
  expect(brain()).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(brain());
  expect(seen.setOpen).toHaveBeenLastCalledWith(true);
  seen.open = true;
  view.rerender(<Shell key="open" />);
  expect(brain()).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(brain());
  expect(seen.setOpen).toHaveBeenLastCalledWith(false);
});
