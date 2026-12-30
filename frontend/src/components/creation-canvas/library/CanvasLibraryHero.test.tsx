import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { ChatInputProps } from '@/components/ChatInput';
import { CanvasLibraryHero } from './CanvasLibraryHero';

const host = vi.hoisted(() => ({
  signedIn: false, guest: vi.fn(() => 'guest'), local: vi.fn(() => 'workspace'), push: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: host.push }) }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ isAuthenticated: host.signedIn }) }));
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ ready: true, hasTenant: host.signedIn }) }));
vi.mock('@/lib/guestPromptCapture', () => ({ startGuestCreationSession: host.guest }));
vi.mock('@/lib/pendingWork', () => ({ createLocalCreationSession: host.local, isBoardBeingCreated: () => false }));
vi.mock('@/components/usePlanLimitWall', () => ({ usePlanLimitWall: () => ({ report: vi.fn() }) }));
vi.mock('@/lib/templates/apply', () => ({ applyTemplateEntry: vi.fn() }));
vi.mock('@/lib/brain/hooks/useGuestComposer', () => ({
  useGuestComposer: () => ({ chatMode: 'chat', autoMode: true, signedIn: false, account: null }),
}));
vi.mock('@/components/ChatInput', () => ({
  ChatInput: (props: ChatInputProps) => (
    <button onClick={() => props.onSubmit()}>{[props.chatMode, props.autoMode, props.signedIn].join('/')}</button>
  ),
}));

it.each([false, true])('regression: /create shares first-turn controls and starts in the selected mode (signed in %s)', async signedIn => {
  host.signedIn = signedIn;
  render(<CanvasLibraryHero />);
  fireEvent.click(screen.getByRole('button', { name: 'chat/true/' + signedIn }));
  await waitFor(() => {
    if (signedIn) expect(host.local).toHaveBeenCalledWith('', 'chat');
    else expect(host.guest).toHaveBeenCalledWith('', { surface: 'canvas', mode: 'chat' });
  });
});
