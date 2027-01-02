// @vitest-environment jsdom
/** The editor tab's board: its own composer runs what the board registers, and the chat drawn in it keeps its own commands. */
import { useEffect, useState, type ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ComposerCommandsProvider, useRegisterComposerCommands, type ComposerCommandContribution } from '@seanhogg/builderforce-brain-embedded';
import { useWebComposerRegistry } from '@/lib/brain/composerCommands/useWebComposerRegistry';
import messages from '@/i18n/messages/en.json';
import type { InitData } from '../bridge/vscodeBridge';
import { act, cleanup, render, screen } from '../visualization/reactHarness.test-util';

const JOBS: ComposerCommandContribution = { agents: [{ value: 'CMO' }], executors: { assign: async () => ({ kind: 'text', tone: 'info', lines: [] }) } };
/** A composer as the canvas and the chat have one: it lists `/assign` once somebody has registered it where it stands. */
function Composer({ id }: { id: string }) {
  const command = useWebComposerRegistry().get('assign');
  return <output data-testid={id}>{command ? JSON.stringify({ ok: command.availability.ok, spoken: command.spoken }) : 'none'}</output>;
}
vi.mock('./HostScopeProviders', () => ({ HostScopeProviders: ({ children }: { children: ReactNode }) => children }));
const h = vi.hoisted(() => ({ post: vi.fn(), sessions: null as unknown, asked: vi.fn(), props: {} as Record<string, unknown> }));
vi.mock('../bridge/vscodeBridge', () => ({ post: h.post }));
vi.mock('@/lib/canvas/WorldSessionsContext', () => ({ WorldSessionsProvider: ({ children }: { children: ReactNode }) => children, useWorldSessions: () => h.sessions }));
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: ({ hostSurfaces, ...props }: { hostSurfaces: { chat: ReactNode }; sessionId: string }) => {
    useRegisterComposerCommands(JOBS);
    useEffect(() => { h.props = props; });
    useSessionChatAsked(props.sessionId, h.asked);
    return <><Composer id="canvas" />{hostSurfaces.chat}</>;
  },
}));

import { SessionDesk } from '@builderforce/knowledge-graph-view';
import { useSessionChatAsked } from '@/lib/canvas/sessionChatAsked';
import { CanvasIntlProvider } from './CanvasIntlProvider';
import { EditorBoard } from './EditorBoard';

afterEach(() => { cleanup(); vi.clearAllMocks(); h.sessions = null; });

const board = (session: Partial<NonNullable<InitData['session']>>) => <CanvasIntlProvider locale="en" messages={messages as never}>
  <EditorBoard init={{ signedIn: true, labels: {}, surface: 'room' } as unknown as InitData} session={{ id: 's1', ...session } as NonNullable<InitData['session']>} chat={null} />
</CanvasIntlProvider>;

it('regression: the board opens as its address asks, as on the web', () => {
  render(board({ focusId: 'mail', focusRequest: 2, query: 'focus=mail&share=1&surface=app&starter=designer&prompt=Go' }));
  expect(h.props).toMatchObject({ initialFocusId: 'mail', focusRequest: 2, initialShareOpen: true, initialSurface: 'app', initialStarter: 'designer', initialPrompt: 'Go' });
  cleanup();
  render(board({}));
  expect(h.props).toMatchObject({ initialSurface: 'room', initialShareOpen: false, initialPrompt: null });
});

it('regression: a tab opened for the session\'s chat opens it, once for each time it was asked for', () => {
  const push: { current: (session: { chat: boolean; focusRequest: number }) => void } = { current: () => undefined };
  function Tab() {
    const [session, setSession] = useState({ chat: true, focusRequest: 1 });
    push.current = setSession;
    return board(session);
  }
  render(<Tab />);
  expect(h.asked).toHaveBeenCalledOnce();
  act(() => push.current({ chat: true, focusRequest: 1 }));
  expect(h.asked).toHaveBeenCalledOnce();
  act(() => push.current({ chat: true, focusRequest: 2 }));
  expect(h.asked).toHaveBeenCalledTimes(2);
});

it.each(['deleted', 'archived'] as const)('regression: a session %s in the tab\'s World is told to the host', (kind) => {
  const desk = new SessionDesk();
  h.sessions = { manage: { desk } };
  render(board({}));
  act(() => desk.did({ kind, id: 'other', title: 'Other' }));
  expect(h.post).not.toHaveBeenCalled();
  act(() => desk.did({ kind, id: 's1', title: 'One' }));
  expect(h.post).toHaveBeenCalledExactlyOnceWith('session.gone', { sessionId: 's1' });
});

it('regression: the canvas composer in the editor tab has /assign, and takes it as a plain sentence too', () => {
  const chat = <ComposerCommandsProvider><Composer id="chat" /></ComposerCommandsProvider>;
  render(<CanvasIntlProvider locale="en" messages={messages as never}>
    <EditorBoard init={{ signedIn: true, labels: {} } as unknown as InitData} session={{ id: 's1' } as NonNullable<InitData['session']>} chat={chat} />
  </CanvasIntlProvider>);
  expect(screen.getByTestId('canvas').textContent).toBe(JSON.stringify({ ok: true, spoken: true }));
  expect(screen.getByTestId('chat').textContent).toBe('none');
});
