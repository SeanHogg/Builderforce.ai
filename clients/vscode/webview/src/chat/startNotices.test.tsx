// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { cleanup, fireEvent, render, screen } from '../visualization/reactHarness.test-util';
import { NoFolderNotice } from './NoFolderNotice';
import { SignedOutBanner, SignedOutNotice } from './SignedOutBanner';

const post = vi.hoisted(() => vi.fn());
vi.mock('../bridge/vscodeBridge', () => ({ post }));
beforeEach(() => post.mockClear());
afterEach(cleanup);

it('regression: the former welcome view\'s jobs, sign in and open a folder, have a button', () => {
  render(<><SignedOutNotice labels={{}} /><NoFolderNotice init={{ hasWorkspace: false, labels: {} }} /></>);
  for (const [name, message] of [['Sign in', 'signin'], ['Connect a provider', 'connectProvider'], ['Use a local model', 'downloadLocalModel'], ['Open folder', 'workspace.openFolder']] as const) {
    fireEvent.click(screen.getByRole('button', { name }));
    expect(post).toHaveBeenLastCalledWith(message);
  }
});

it('says nothing about a folder when one is open, nor above a chat that a local model can answer', () => {
  const init = { signedIn: false, localModels: [{ id: 'm', label: 'M', runtime: 'bfi' }], hasWorkspace: true, labels: {} } as unknown as InitData;
  const { container } = render(<><SignedOutBanner init={init} /><NoFolderNotice init={init} /></>);
  expect(container.textContent).toBe('');
});
