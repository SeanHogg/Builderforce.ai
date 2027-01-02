// @vitest-environment jsdom
/** The editor tab's board: its own composer runs what the board registers, and the chat drawn in it keeps its own commands. */
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ComposerCommandsProvider, useRegisterComposerCommands, type ComposerCommandContribution } from '@seanhogg/builderforce-brain-embedded';
import { useWebComposerRegistry } from '@/lib/brain/composerCommands/useWebComposerRegistry';
import messages from '@/i18n/messages/en.json';
import type { InitData } from '../bridge/vscodeBridge';
import { cleanup, render, screen } from '../visualization/reactHarness.test-util';

const JOBS: ComposerCommandContribution = { agents: [{ value: 'CMO' }], executors: { assign: async () => ({ kind: 'text', tone: 'info', lines: [] }) } };
/** A composer as the canvas and the chat have one: it lists `/assign` once somebody has registered it where it stands. */
function Composer({ id }: { id: string }) {
  const command = useWebComposerRegistry().get('assign');
  return <output data-testid={id}>{command ? JSON.stringify({ ok: command.availability.ok, spoken: command.spoken }) : 'none'}</output>;
}
vi.mock('./HostScopeProviders', () => ({ HostScopeProviders: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/lib/canvas/WorldSessionsContext', () => ({ WorldSessionsProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: ({ hostSurfaces }: { hostSurfaces: { chat: ReactNode } }) => {
    useRegisterComposerCommands(JOBS);
    return <><Composer id="canvas" />{hostSurfaces.chat}</>;
  },
}));

import { CanvasIntlProvider } from './CanvasIntlProvider';
import { EditorBoard } from './EditorBoard';

afterEach(cleanup);

it('regression: the canvas composer in the editor tab has /assign, and takes it as a plain sentence too', () => {
  const chat = <ComposerCommandsProvider><Composer id="chat" /></ComposerCommandsProvider>;
  render(<CanvasIntlProvider locale="en" messages={messages as never}>
    <EditorBoard init={{ signedIn: true, labels: {} } as unknown as InitData} session={{ id: 's1' } as NonNullable<InitData['session']>} chat={chat} />
  </CanvasIntlProvider>);
  expect(screen.getByTestId('canvas').textContent).toBe(JSON.stringify({ ok: true, spoken: true }));
  expect(screen.getByTestId('chat').textContent).toBe('none');
});
