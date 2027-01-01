// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { cleanup, fireEvent, render, screen } from '../visualization/reactHarness.test-util';
import { NoFolderNotice } from './NoFolderNotice';
import { AccountNotice, SignedOutBanner } from './SignedOutBanner';

const post = vi.hoisted(() => vi.fn());
vi.mock('../bridge/vscodeBridge', () => ({ post }));
beforeEach(() => post.mockClear());
afterEach(cleanup);

it('regression: the former welcome view\'s jobs, sign in and open a folder, have a button', () => {
  const init = { signedIn: false, hasWorkspace: false, labels: {} } as unknown as InitData;
  const { container } = render(<><SignedOutBanner init={init} /><NoFolderNotice init={init} /></>);
  // What needs no account comes first; signing in is the last choice.
  expect([...container.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Use a local model', 'Connect a provider', 'Sign in', 'Open folder']);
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

it('an account page offers the sign-in and the training that needs none', () => {
  render(<AccountNotice labels={{}} />);
  for (const [name, message] of [['Sign in', 'signin'], ['Train a model', 'trainModel']] as const) {
    fireEvent.click(screen.getByRole('button', { name }));
    expect(post).toHaveBeenLastCalledWith(message);
  }
});
