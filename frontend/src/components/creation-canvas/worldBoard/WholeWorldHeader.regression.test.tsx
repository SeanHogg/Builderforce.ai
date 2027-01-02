// @vitest-environment jsdom
/** regression: the whole World has the World's own header, signed in or not, with nothing in it that acts on a board hidden behind the page. */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { BoardHeaderAttention, BoardHeaderSlot } from '@/components/shell/BoardHeaderSlot';

const seen = vi.hoisted(() => ({ signedIn: true, open: false, setOpen: vi.fn(), members: [] as unknown[] }));

vi.mock('@/lib/AuthContext', () => {
  const member = { isAuthenticated: true, tenant: { id: 't' } }, guest = { isAuthenticated: false, tenant: null };
  const auth = () => (seen.signedIn ? member : guest);
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/brain', () => ({ useOptionalBrainContext: () => ({ open: seen.open, setOpen: seen.setOpen }) }));
vi.mock('@/lib/team/useTeamRoster', () => ({ useTeamRoster: () => ({ members: seen.members, loading: false }) }));
vi.mock('@/lib/knowledge/useAgentWorldCopy', () => ({ useAgentWorldCopy: () => ({ brain: 'Brain', brainTitle: 'Talk to Brain' }) }));
vi.mock('@/components/TenantProjectSwitcher', () => ({ TenantProjectSwitcher: () => <div data-testid="workspace" /> }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [{ id: 'a', title: 'App A' }], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => true }) }));
vi.mock('@/components/apps/CanvasAppPanel', () => ({ CanvasAppPanel: () => null }));

import { installPhoneViewport } from '@/test/phoneViewport';
import { openWorldLayout } from '@/lib/canvas/worldLayoutStore';
import { WorldHeaderToolsProvider } from '../chrome/worldHeaderTools';
import { buildState, leaveBuild } from '../worldBuild/worldBuildStore';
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
  Object.assign(seen, { signedIn: true, open: false, members: [] });
  seen.setOpen.mockReset();
});

it.each([true, false])('regression: project, Build, a phone\'s New, people and Brain stand in it, and neither Saved nor Share (signed in: %s)', (signedIn) => {
  seen.signedIn = signedIn;
  render(<Shell />);
  expect(parts()).toEqual(['project', 'build', 'new', 'people', 'brain']);
});

it('regression: on a phone Build stands in the project menu, which closes once Build is on', () => {
  openWorldLayout(null);
  const phone = installPhoneViewport(360);
  try {
    render(<Shell />);
    expect(screen.queryByTestId('whole-world-build')).toBeNull();
    fireEvent.click(within(screen.getByTestId('project-menu')).getByRole('button'));
    fireEvent.click(within(screen.getByTestId('agent-world-header-fold')).getByTestId('whole-world-build'));
    expect(buildState().on).toBe(true);
    expect(screen.queryByTestId('agent-world-header-fold')).toBeNull();
  } finally {
    act(() => leaveBuild());
    phone.restore();
  }
});

it('regression: its project menu opens with no session marked as the one on screen, and offers no Share', () => {
  render(<Shell />);
  fireEvent.click(within(screen.getByTestId('project-menu')).getByRole('button'));
  expect(screen.getByTestId('workspace')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'App A' })).not.toHaveAttribute('aria-current');
  expect(screen.queryByTestId('project-switcher-share')).toBeNull();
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
