import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AdminDirectoryPage, AdminDirectoryQuery } from '@/lib/adminApi';
import { useAdminData } from '@/components/admin/adminShared';

/** Rows per page in the admin directories. */
export const ADMIN_DIRECTORY_PAGE_SIZE = 100;

/**
 * Server-side search + paging for an admin directory (workspaces, users): owns the
 * applied query and the offset, and loads the page through the shared `useAdminData`.
 */
export function useAdminDirectory<T>(fetchPage: (query: AdminDirectoryQuery) => Promise<AdminDirectoryPage<T>>) {
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const data = useAdminData(() => fetchPage({ q, limit: ADMIN_DIRECTORY_PAGE_SIZE, offset }), [q, offset]);
  return {
    ...data,
    rows: data.data?.rows ?? [],
    total: data.data?.total ?? 0,
    q,
    offset,
    search: (next: string) => { setQ(next.trim()); setOffset(0); },
    setOffset,
  };
}

/** The search box and Prev / Next pager every directory shares. */
export function AdminDirectoryControls({ placeholder, q, offset, total, onSearch, onOffset }: {
  placeholder: string;
  q: string;
  offset: number;
  total: number;
  onSearch: (q: string) => void;
  onOffset: (offset: number) => void;
}) {
  const t = useTranslations('admin');
  const [draft, setDraft] = useState(q);
  const to = Math.min(offset + ADMIN_DIRECTORY_PAGE_SIZE, total);
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
      <form onSubmit={(event) => { event.preventDefault(); onSearch(draft); }} style={{ display: 'flex', gap: 8, flex: '1 1 260px' }}>
        <input className="admin-select" type="search" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={placeholder} aria-label={placeholder} style={{ flex: 1 }} />
        <button type="submit" className="btn-ghost">{t('common.search')}</button>
      </form>
      {total > ADMIN_DIRECTORY_PAGE_SIZE && (
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
          <button type="button" className="btn-ghost" disabled={offset === 0} onClick={() => onOffset(Math.max(0, offset - ADMIN_DIRECTORY_PAGE_SIZE))}>{t('common.prev')}</button>
          <span>{t('auditlog.pagination', { from: offset + 1, to, total })}</span>
          <button type="button" className="btn-ghost" disabled={to >= total} onClick={() => onOffset(offset + ADMIN_DIRECTORY_PAGE_SIZE)}>{t('common.next')}</button>
        </span>
      )}
    </div>
  );
}
