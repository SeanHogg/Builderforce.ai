import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { GuestRoomJoinCard } from './GuestRoomJoinCard';

const { report } = vi.hoisted(() => ({ report: vi.fn(async () => undefined) }));
vi.mock('@/lib/pendingWork', () => ({ reportStudioFailure: report }));
vi.mock('@/lib/guestRoomApi', () => ({
  joinGuestRoom: async () => ({ code: 'ROOM' }),
  getGuestDisplayName: () => 'Sam',
  setGuestDisplayName: vi.fn(),
}));

it('regression: stays busy while the room is being opened, and gives the button back when that fails', async () => {
  const failure = new Error('no board');
  let fail: () => void = () => undefined;
  const onJoined = vi.fn(() => new Promise<void>((_resolve, reject) => { fail = () => reject(failure); }));
  render(<GuestRoomJoinCard code="ROOM" onJoined={onJoined} />);
  const button = screen.getByRole('button');
  fireEvent.click(button);
  await waitFor(() => expect(onJoined).toHaveBeenCalledTimes(1));
  expect(button).toBeDisabled();
  fail();
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(report).toHaveBeenCalledWith('guestRoom.joined', failure);
});
