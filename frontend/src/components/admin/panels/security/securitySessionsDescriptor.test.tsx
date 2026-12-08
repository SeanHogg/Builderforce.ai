import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { resolveLocalCompare } from '@/components/collection/useCollectionSort';
import { API_ORDER, securitySessionsDescriptor, sessionSearchText, type SessionRow } from './securitySessionsDescriptor';

const t = ((key: string) => key) as never;
const descriptor = securitySessionsDescriptor(t, (iso) => `fmt:${iso}`, vi.fn());
const text = (node: React.ReactNode) => renderToStaticMarkup(<>{node}</>).replace(/<[^>]*>/g, '');
const row = (over: Partial<SessionRow> = {}): SessionRow => ({
  id: 's1', sessionName: 'Laptop', userAgent: 'UA/1.0', ipAddress: '10.0.0.1', isActive: true,
  createdAt: '2026-01-01', lastSeenAt: '2026-02-02', activeTokens: 3, ...over,
});
const cell = (key: string, r: SessionRow) => descriptor.columns.find((c) => c.key === key)!.cell(r);

describe('securitySessionsDescriptor', () => {
  it('regression: sessions table keeps its columns after moving onto LocalCollection', () => {
    // Old <th> order: colName, colUserAgent, colIp, colTokens, colLastSeen, (blank revoke column).
    expect(descriptor.columns.map((c) => c.header)).toEqual([
      'security.colName', 'security.colUserAgent', 'security.colIp', 'security.colTokens', 'security.colLastSeen', '',
    ]);
    expect(descriptor.columns.map((c) => c.key)).toEqual(['name', 'userAgent', 'ip', 'tokens', 'lastSeen', 'actions']);
  });

  it('is a read-only collection with a default sort and empty-state key', () => {
    expect(descriptor.entity).toBeNull();
    expect(descriptor.defaultSort).toEqual({ key: API_ORDER, dir: 'asc' });
    expect(descriptor.emptyKey).toBe('empty');
  });

  it('regression: first paint keeps the API order (no column owns the default sort key)', () => {
    expect(resolveLocalCompare(descriptor, descriptor.defaultSort.key)).toBeNull();
  });

  it('search matches session name and user agent', () => {
    expect(sessionSearchText(row({ sessionName: 'Laptop', userAgent: 'Firefox' }))).toContain('Laptop');
    expect(sessionSearchText(row({ sessionName: 'Laptop', userAgent: 'Firefox' }))).toContain('Firefox');
    expect(sessionSearchText(row({ sessionName: null, userAgent: null })).trim()).toBe('');
  });

  it('revoke action hands the row to onRevoke', () => {
    const onRevoke = vi.fn();
    const d = securitySessionsDescriptor(t, (iso) => iso, onRevoke);
    const r = row({ id: 'target' });
    const button = d.columns.find((c) => c.key === 'actions')!.cell(r) as React.ReactElement<{ onClick: () => void }>;
    button.props.onClick();
    expect(onRevoke).toHaveBeenCalledWith(r);
  });

  it('regression: cells render the same values the old <td>s did', () => {
    const r = row();
    expect(text(cell('name', r))).toBe('Laptop');
    expect(text(cell('userAgent', r))).toBe('UA/1.0');
    expect(text(cell('ip', r))).toBe('10.0.0.1');
    expect(text(cell('tokens', r))).toBe('3');
    expect(text(cell('lastSeen', r))).toBe('fmt:2026-02-02');
    expect(cell('actions', r)).toBeTruthy();
  });

  it('regression: missing fields fall back to an em dash', () => {
    const r = row({ sessionName: null, userAgent: null, ipAddress: null, lastSeenAt: '' });
    expect(['name', 'userAgent', 'ip', 'lastSeen'].map((k) => text(cell(k, r)))).toEqual(['—', '—', '—', '—']);
  });

  it('sorts by name', () => {
    const name = descriptor.columns[0].compare!;
    expect([row({ sessionName: 'b' }), row({ sessionName: 'a' })].sort(name).map((r) => r.sessionName)).toEqual(['a', 'b']);
  });
});
