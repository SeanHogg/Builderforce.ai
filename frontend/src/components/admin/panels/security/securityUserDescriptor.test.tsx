import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AdminSecurityUser } from '@/lib/adminApi';
import { resolveLocalCompare } from '@/components/collection/useCollectionSort';
import { API_ORDER } from './securitySessionsDescriptor';
import { securityUserDescriptor, userSearchText } from './securityUserDescriptor';

const t = ((key: string) => key) as never;
const text = (node: React.ReactNode) => renderToStaticMarkup(<>{node}</>).replace(/<[^>]*>/g, '');
const user = (over: Partial<AdminSecurityUser> = {}) =>
  ({ id: 'u1', email: 'a@b.co', mfaEnabled: true, activeSessions: 2, activeTokens: 5, ...over }) as AdminSecurityUser;
const cell = (d: ReturnType<typeof securityUserDescriptor>, key: string, u: AdminSecurityUser) =>
  d.columns.find((c) => c.key === key)!.cell(u);

describe('securityUserDescriptor', () => {
  const descriptor = securityUserDescriptor(t, null, vi.fn());

  it('regression: users table keeps its columns after moving onto LocalCollection', () => {
    // Old <th> order: colEmail, colMfa, colSessions, colTokens, (blank details column).
    expect(descriptor.columns.map((c) => c.header)).toEqual([
      'security.colEmail', 'security.colMfa', 'security.colSessions', 'security.colTokens', '',
    ]);
    expect(descriptor.columns.map((c) => c.key)).toEqual(['email', 'mfa', 'sessions', 'tokens', 'actions']);
  });

  it('is a read-only collection with a default sort and empty-state key', () => {
    expect(descriptor.entity).toBeNull();
    expect(descriptor.defaultSort).toEqual({ key: API_ORDER, dir: 'asc' });
    expect(descriptor.emptyKey).toBe('empty');
  });

  it('regression: first paint keeps the API order (no column owns the default sort key)', () => {
    expect(resolveLocalCompare(descriptor, descriptor.defaultSort.key)).toBeNull();
  });

  it('search matches email, display name and username', () => {
    const text = userSearchText(user({ displayName: 'Ada Lovelace', username: 'ada' }));
    expect(text).toContain('a@b.co');
    expect(text).toContain('Ada Lovelace');
    expect(text).toContain('ada');
  });

  it('regression: cells render the same values the old <td>s did', () => {
    const u = user();
    expect(text(cell(descriptor, 'email', u))).toBe('a@b.co');
    expect(text(cell(descriptor, 'mfa', u))).toBe('✓');
    expect(text(cell(descriptor, 'mfa', user({ mfaEnabled: false })))).toBe('—');
    expect(text(cell(descriptor, 'sessions', u))).toBe('2');
    expect(text(cell(descriptor, 'tokens', u))).toBe('5');
  });

  it('regression: the details toggle shows hide when selected and reports the toggled id', () => {
    const onSelect = vi.fn();
    const selected = securityUserDescriptor(t, 'u1', onSelect);
    const button = cell(selected, 'actions', user()) as React.ReactElement<{ onClick: () => void; children: string }>;
    expect(button.props.children).toBe('common.hideDetails');
    button.props.onClick();
    expect(onSelect).toHaveBeenCalledWith(null);

    const other = cell(descriptor, 'actions', user()) as React.ReactElement<{ onClick: () => void; children: string }>;
    expect(other.props.children).toBe('common.details');
  });
});
