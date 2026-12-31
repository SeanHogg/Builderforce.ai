/** The invite waits for the board to be saved and for the server's answer: the button says so meanwhile. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  notify: vi.fn(),
  unsavedText: vi.fn(),
  invite: vi.fn(),
  draft: { email: 'person@example.test', role: 'editor', setEmail: () => undefined, setRole: () => undefined },
}));

vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { invite: world.invite } }));
vi.mock('@/lib/canvasHost', () => ({ canvasWebOrigin: () => 'https://builderforce.ai' }));
vi.mock('@/components/guest/GuestInviteLink', () => ({ GuestInviteLink: () => null }));
vi.mock('@/components/guest/GuestCollaboratorNotice', () => ({ GuestCollaboratorNotice: () => null }));
vi.mock('../CanvasInviteLinkPanel', () => ({ CanvasInviteLinkPanel: () => null }));
vi.mock('../hooks/useUnsavedBoardText', () => ({ useUnsavedBoardText: () => world.unsavedText }));
vi.mock('../canvasBoardSlices', () => ({
  useCanvasMenusSlice: () => ({ shareOpen: true, closeShareSheet: () => undefined }),
  useCanvasTemplatesSlice: () => ({ inviteDraft: world.draft }),
}));
vi.mock('../canvasRuntimeContext', () => ({
  useCanvasRoom: () => ({
    sharedRoom: {}, inRoom: false, currentUserId: 'me', allMembers: [], setAllMembers: () => undefined, pendingInvitations: [], setPendingInvitations: () => undefined,
  }),
}));
vi.mock('../canvasActionsContext', () => ({ useCanvasActionGroup: () => ({ exportSession: () => undefined }) }));
vi.mock('./canvasSessionContext', () => ({
  useCanvasSessionFacts: () => ({ sessionId: 's1', persistence: 'account', role: 'editor', notify: world.notify, requireAccount: () => undefined }),
}));

import { CanvasInviteSheet } from './CanvasInviteSheet';

beforeEach(() => {
  world.notify.mockReset();
  world.invite.mockReset();
  world.unsavedText.mockReset();
});

it('regression: the invite button is busy and says so while it waits, then is itself again', async () => {
  let answer: (text: string) => void = () => undefined;
  world.unsavedText.mockReturnValue(new Promise<string>((resolve) => { answer = resolve; }));
  render(<CanvasInviteSheet />);
  const button = screen.getByRole('button', { name: 'creationCanvas.invite' });
  expect(button).toHaveAttribute('aria-busy', 'false');

  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-busy', 'true');
  expect(button).toBeDisabled();
  expect(button).toHaveTextContent('creationCanvas.inviting');

  await act(async () => { answer('not saved yet'); });
  await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
  expect(button).toBeEnabled();
  expect(button).toHaveTextContent('creationCanvas.invite');
  expect(world.notify).toHaveBeenCalledWith('not saved yet');
  expect(world.invite).not.toHaveBeenCalled();
});
