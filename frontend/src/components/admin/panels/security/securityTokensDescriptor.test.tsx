import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { resolveLocalCompare } from '@/components/collection/useCollectionSort';
import { API_ORDER } from './securitySessionsDescriptor';
import { securityTokensDescriptor, shortJti, tokenSearchText, type TokenRow } from './securityTokensDescriptor';

const t = ((key: string) => key) as never;
const descriptor = securityTokensDescriptor(t, (iso) => `fmt:${iso}`, vi.fn());
const text = (node: React.ReactNode) => renderToStaticMarkup(<>{node}</>).replace(/<[^>]*>/g, '');
const row = (over: Partial<TokenRow> = {}): TokenRow => ({
  jti: 'abcdefghijklmnop', tokenType: 'web', tenantId: 7, issuedAt: '2026-01-01', expiresAt: '2026-03-03',
  lastSeenAt: '2026-02-02', isActive: true, ...over,
});
const cell = (key: string, r: TokenRow) => descriptor.columns.find((c) => c.key === key)!.cell(r);

describe('securityTokensDescriptor', () => {
  it('regression: tokens table keeps its columns after moving onto LocalCollection', () => {
    // Old <th> order: colJti, colType, colTenant, colExpires, colActive, (blank revoke column).
    expect(descriptor.columns.map((c) => c.header)).toEqual([
      'security.colJti', 'security.colType', 'security.colTenant', 'security.colExpires', 'security.colActive', '',
    ]);
    expect(descriptor.columns.map((c) => c.key)).toEqual(['jti', 'type', 'tenant', 'expires', 'active', 'actions']);
  });

  it('is a read-only collection with a default sort and empty-state key', () => {
    expect(descriptor.entity).toBeNull();
    expect(descriptor.defaultSort).toEqual({ key: API_ORDER, dir: 'asc' });
    expect(descriptor.emptyKey).toBe('empty');
  });

  it('regression: first paint keeps the API order (no column owns the default sort key)', () => {
    expect(resolveLocalCompare(descriptor, descriptor.defaultSort.key)).toBeNull();
  });

  it('search matches the full JTI', () => {
    expect(tokenSearchText(row({ jti: 'abcdefghijklmnop' }))).toBe('abcdefghijklmnop');
  });

  it('revoke action hands the row to onRevoke', () => {
    const onRevoke = vi.fn();
    const d = securityTokensDescriptor(t, (iso) => iso, onRevoke);
    const r = row({ jti: 'target-jti-000' });
    const button = d.columns.find((c) => c.key === 'actions')!.cell(r) as React.ReactElement<{ onClick: () => void }>;
    button.props.onClick();
    expect(onRevoke).toHaveBeenCalledWith(r);
  });

  it('regression: cells render the same values the old <td>s did', () => {
    const r = row();
    expect(text(cell('jti', r))).toBe('abcdefghijkl…');
    expect(shortJti(r)).toBe('abcdefghijkl…');
    expect(text(cell('type', r))).toBe('web');
    expect(text(cell('tenant', r))).toBe('7');
    expect(text(cell('expires', r))).toBe('fmt:2026-03-03');
    expect(text(cell('active', r))).toBe('✓');
    expect(cell('actions', r)).toBeTruthy();
  });

  it('regression: a missing tenant renders an em dash and an inactive token a dash', () => {
    const r = row({ tenantId: null, isActive: false });
    expect(text(cell('tenant', r))).toBe('—');
    expect(text(cell('active', r))).toBe('—');
  });

  it('sorts a numeric tenant id without throwing', () => {
    const tenant = descriptor.columns.find((c) => c.key === 'tenant')!.compare!;
    expect([row({ tenantId: 9 }), row({ tenantId: null })].sort(tenant).map((r) => r.tenantId)).toEqual([null, 9]);
  });
});
