// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { accountHasWorkspaces, rememberWorkspaceAccount } from './workspaceAccounts';

afterEach(() => localStorage.clear());

describe('workspace accounts', () => {
  it('knows the workspaces one person worked in, and not another person\'s', () => {
    rememberWorkspaceAccount('1', 'ada');
    rememberWorkspaceAccount('2', 'ada');
    rememberWorkspaceAccount('3', 'bob');
    expect(accountHasWorkspaces('ada', ['1', '2'])).toBe(true);
    expect(accountHasWorkspaces('ada', ['1', '3'])).toBe(false);
    expect(accountHasWorkspaces('bob', ['1'])).toBe(false);
  });
});
