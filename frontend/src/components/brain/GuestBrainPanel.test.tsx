import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ view: [] as Array<Record<string, unknown>>, input: [] as Array<Record<string, unknown>> }));
const session = vi.hoisted(() => ({ value: null as unknown }));

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('next/link', () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock('@/i18n/useBrainTimelineLabels', () => ({ useBrainTimelineLabels: () => ({}) }));
// The composer is drawn too (it was not before): the guest's "Show execution steps" toggle lives on it.
vi.mock('@/components/ai-surface/WebAiSurface', () => ({ WebAiSurface: ({ thread, composer }: { thread: ReactNode; composer?: ReactNode }) => <div>{thread}{composer}</div> }));
vi.mock('@/components/ChatMessageContent', () => ({ ChatMessageContent: () => null }));
vi.mock('@/components/ChatInput', () => ({ ChatInput: (props: Record<string, unknown>) => { seen.input.push(props); return null; } }));
vi.mock('@/components/brain/BrainCapabilityPicker', () => ({ BrainCapabilityPicker: () => null }));
vi.mock('@/components/brain/GuestRoomBar', () => ({ GuestRoomBar: () => null }));
vi.mock('@/components/guest/GuestRoomJoinCard', () => ({ GuestRoomJoinCard: () => null }));
vi.mock('@/components/brain/GuestRoomMeeting', () => ({ GuestRoomMeeting: () => null }));
vi.mock('./GuestBrainWalls', () => ({ GuestCapWall: () => null, GuestDisabledCTA: () => null }));
vi.mock('./useModelRemedies', () => ({ useModelRemedies: () => ({ labels: {} }) }));
vi.mock('./useGuestBrainSession', async () => {
  const { useGuestComposer } = await import('@/lib/brain/hooks/useGuestComposer');
  return { useGuestBrainSession: () => ({ ...session.value as object, composer: useGuestComposer() }) };
});
vi.mock('@/lib/brain/webAttachmentDownload', () => ({ webAttachmentDownload: vi.fn() }));
vi.mock('@seanhogg/builderforce-brain-ui', () => ({
  BrainConversationView: (props: Record<string, unknown>) => { seen.view.push(props); return <div data-testid="conversation-view" />; },
  ChatErrorBanner: () => null,
  SurfaceEmptyState: () => null,
  SurfaceHeader: () => null,
  TranslationPickerScope: ({ children }: { children: ReactNode }) => <>{children}</>,
  requestComposerMenu: vi.fn(),
  // Up / Down prompt history: the guest composer is given the visitor's earlier messages.
  useUserPromptHistory: () => [],
}));

import { GuestBrainPanel } from './GuestBrainPanel';
import { EXECUTION_STEPS_STORAGE_KEY } from '@seanhogg/builderforce-brain-embedded';

function guestSession(overrides: { streamingText?: string; peer?: { name: string; text: string } | null; sending?: boolean } = {}) {
  return {
    ready: true, enabled: true, pendingInvite: false, inRoom: false, roomCode: null, activeChatId: 7, capReached: false,
    visibleMessages: [{ id: 1 }],
    conv: {
      messages: [{ id: 1, role: 'user', content: 'hi' }], trace: [{ ts: 't', category: 'tool', label: 'x' }], streamingText: overrides.streamingText ?? '',
      sending: overrides.sending ?? false, activity: null, pendingTurn: undefined, servedBy: undefined, loadingMessages: false,
      clearError: vi.fn(), retryLastTurn: vi.fn(), stop: vi.fn(), error: '', errorAction: null,
    },
    room: { streamingPeer: overrides.peer ?? null, participants: [], state: null },
    roomError: null, input: '', modelSelection: { mode: 'auto' }, modeGate: {},
  };
}

describe('GuestBrainPanel', () => {
  beforeEach(() => { seen.view.length = 0; seen.input.length = 0; window.localStorage.clear(); });

  it('regression: the guest transcript is THE shared BrainConversationView, not a bare BrainTimeline', () => {
    session.value = guestSession({ sending: true });
    render(<GuestBrainPanel variant="docked" />);
    expect(screen.getByTestId('conversation-view')).toBeInTheDocument();
    const props = seen.view[seen.view.length - 1]!;
    // The conversation's REAL trace reaches the view (it gates it by the preference), so a guest's live steps show.
    expect((props.conv as { trace: unknown[] }).trace).toEqual([{ ts: 't', category: 'tool', label: 'x' }]);
    expect(props.running).toBe(true);
    // The ONE preference defaults ON (it was always-on before and could not be turned off).
    expect(props.showExecutionSteps).toBe(true);
  });

  it('regression: somebody else\'s streaming turn in a shared room streams through the same view and marks it running', () => {
    session.value = guestSession({ peer: { name: 'Ana', text: 'Drafting...' } });
    render(<GuestBrainPanel variant="docked" />);
    const props = seen.view[seen.view.length - 1]!;
    expect((props.conv as { streamingText: string }).streamingText).toBe('Drafting...');
    expect(props.running).toBe(true);
  });

  it('regression: the visitor\'s stored "Show execution steps" choice (no account) reaches the view', () => {
    window.localStorage.setItem(EXECUTION_STEPS_STORAGE_KEY, 'false');
    session.value = guestSession();
    render(<GuestBrainPanel variant="docked" />);
    expect(seen.view[seen.view.length - 1]!.showExecutionSteps).toBe(false);
  });

  it('regression: the guest composer carries the "Show execution steps" toggle, bound to the same stored preference', () => {
    session.value = guestSession();
    render(<GuestBrainPanel variant="docked" />);
    const input = seen.input[seen.input.length - 1]!;
    expect(input.executionSteps).toBe(true);
    expect(input.chatMode).toBe('work');
    for (const action of ['onChatModeChange', 'onAutoModeChange', 'onModelSelectionChange', 'onEffortChange', 'onThinkingChange']) {
      expect(input[action]).toEqual(expect.any(Function));
    }
    expect(typeof input.onExecutionStepsChange).toBe('function');
    act(() => { (input.onExecutionStepsChange as (on: boolean) => void)(false); });
    expect(window.localStorage.getItem(EXECUTION_STEPS_STORAGE_KEY)).toBe('false');
    expect(seen.view[seen.view.length - 1]!.showExecutionSteps).toBe(false);
  });
});
