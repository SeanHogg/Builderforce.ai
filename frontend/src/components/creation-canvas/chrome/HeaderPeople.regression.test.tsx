// @vitest-environment jsdom
/** Who is here: a few faces and a count in the header; everybody, and the workspace's own controls, behind them. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BoardHeaderSlot } from '@/components/shell/BoardHeaderSlot';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { HeaderPeople } from './HeaderPeople';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/components/team/TeamBar', () => ({ TeamBar: ({ onBoard }: { onBoard: unknown[] }) => <p data-testid="team">{onBoard.length}</p> }));
const onScreen = vi.hoisted(() => ({ value: true }));
vi.mock('@/lib/canvas/BoardOnScreenContext', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/canvas/BoardOnScreenContext')>()), useBoardOnScreen: () => onScreen.value }));

const member = (userId: string, displayName: string) => ({ userId, displayName, role: 'editor' });
const PEOPLE = [member('a', 'Ada Hogg'), member('b', 'Bob Hogg'), member('c', 'Cara Hogg'), member('d', 'Dan Hogg'), member('e', 'Eve Hogg')];

const agent = (objectId: string, name: string) => ({ objectId, name, ref: null, seat: null });
const AGENTS = [agent('x', 'Kai'), agent('y', 'Lee')];

function show(members = PEOPLE, mount: ((node: HTMLDivElement | null) => void) | null = null, seatedAgents = AGENTS) {
  const setFollowingUserId = vi.fn();
  const tree = () => <BoardHeaderSlot.Provider value={mount}><CanvasTestValues
    boardState={{ followingUserId: null, setFollowingUserId } as never}
    runtime={{ currentUserId: 'a' } as never}
    actions={{ brain: { rosterMembers: members, seatedAgents } } as never}
  ><HeaderPeople /></CanvasTestValues></BoardHeaderSlot.Provider>;
  const view = render(tree());
  return { setFollowingUserId, view, again: () => view.rerender(tree()), trigger: screen.getByRole('button', { name: new RegExp(`^${members.length} (person|people) on this canvas`) }) };
}

describe('regression: who is here, in the header', () => {
  it('caps the faces at three and counts the overflow', () => {
    const { trigger } = show(PEOPLE, null, []);
    expect(trigger).toHaveTextContent('AHBHCH+2');
    expect(trigger).not.toHaveTextContent('DH');
    expect(trigger).toHaveAttribute('title', '5 people on this canvas');
  });

  it('regression: an agent in the session has a face among them, the shared one, and is named', () => {
    const { trigger } = show();
    expect(trigger).toHaveTextContent('AHBHKA+4');
    expect(within(trigger).getByTitle('Kai')).toBeInTheDocument();
    expect(within(trigger).getByTitle('Kai').style.fontSize, 'its head, not its letters').toMatch(/^0(px)?$/);
    expect(trigger).toHaveAttribute('title', '5 people on this canvas · Kai · Lee');
  });

  it('regression: alone with two agents, all three are seen', () => {
    const { trigger } = show(PEOPLE.slice(0, 1));
    expect(trigger).toHaveTextContent(/^AHKALE$/);
  });

  it('opens everybody, each to follow, and the team to bring in', () => {
    const { trigger, setFollowingUserId } = show();
    fireEvent.click(trigger);
    const roster = screen.getByLabelText('Active collaborators');
    const everybody = within(roster).getAllByRole('button');
    expect(everybody).toHaveLength(PEOPLE.length);
    fireEvent.click(everybody[4]!);
    expect(setFollowingUserId.mock.calls[0]![0](null)).toBe('e');
    expect(screen.getByTestId('team')).toHaveTextContent('2');
  });

  it('puts the workspace\'s own controls on show only while it is open, in one element that stays, and never moves it for a new render', () => {
    const append = vi.spyOn(HTMLElement.prototype, 'append');
    const mounted: (HTMLDivElement | null)[] = [];
    const { trigger, view, again } = show(PEOPLE, (node) => { mounted.push(node); });
    const [box] = mounted;
    expect(box).toBeInstanceOf(HTMLElement);
    expect(box!.isConnected).toBe(false);
    fireEvent.click(trigger);
    expect(screen.getByTestId('canvas-header-people')).toContainElement(box!);
    again();
    expect(append.mock.calls.filter(([node]) => node === box)).toHaveLength(1);
    fireEvent.click(trigger);
    expect(box!.isConnected).toBe(false);
    expect(mounted).toEqual([box]);
    view.unmount();
    expect(mounted).toEqual([box, null]);
  });

  it('a board that is not on screen does not take them', () => {
    onScreen.value = false;
    try {
      const mount = vi.fn();
      show(PEOPLE, mount);
      expect(mount).not.toHaveBeenCalled();
    } finally { onScreen.value = true; }
  });
});
