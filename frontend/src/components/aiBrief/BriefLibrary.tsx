'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { RADAR_CATEGORIES, type RadarCategory } from '@builderforce/ai-brief-contract';
import { EmptyState } from '@/components/ui/EmptyState';
import { FilterChips, type FilterChip } from '@/components/FilterChips';
import { BriefItemCard } from './BriefItemCard';
import { BriefNav } from './BriefNav';
import { libraryHref, readLibraryFilters } from './briefLibraryParams';
import { useBriefLibrary } from './useBriefLibrary';
import styles from './aiBrief.module.css';

/** How long typing pauses before the search is written to the URL (and run). */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * The research library: full-text search plus a category filter over every assessed
 * discovery. Both filters live in the URL (`?q=&category=`), so a search is a link.
 */
export default function BriefLibrary() {
  const t = useTranslations('aiBrief');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => readLibraryFilters(new URLSearchParams(searchParams.toString())), [searchParams]);
  const results = useBriefLibrary(filters);

  // The box owns what is typed; the URL follows it after a pause (replace, so
  // keystrokes do not bury Back under one history entry per character).
  const [draft, setDraft] = useState(filters.q);
  useEffect(() => { setDraft(filters.q); }, [filters.q]);
  useEffect(() => {
    if (draft.trim() === filters.q.trim()) return;
    const timer = setTimeout(() => router.replace(libraryHref(pathname, { ...filters, q: draft }), { scroll: false }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, filters, pathname, router]);

  const chips: FilterChip[] = useMemo(
    () => [
      { id: '', label: t('library.allCategories') },
      ...RADAR_CATEGORIES.map((category) => ({ id: category, label: t(`category.${category}` as never) })),
    ],
    [t],
  );

  const setCategory = (id: string) =>
    router.push(libraryHref(pathname, { q: filters.q, category: id as RadarCategory | '' }), { scroll: false });
  /** A search or category is applied: an empty result is "nothing matches", not "nothing published yet". */
  const filtered = filters.q.trim() !== '' || filters.category !== '';
  const clear = () => router.push(libraryHref(pathname, { q: '', category: '' }), { scroll: false });

  return (
    <main className={styles.page}>
      <BriefNav current="library" />
      <header className={styles.section}>
        <span className={styles.eyebrow}>{t('library.eyebrow')}</span>
        <h1 className={styles.title}>{t('library.heading')}</h1>
        <p className={styles.lede}>{t('library.description')}</p>
      </header>

      <div className={styles.libraryControls}>
        <input
          type="search"
          className={styles.search}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('library.searchPlaceholder')}
          aria-label={t('library.searchLabel')}
        />
        <FilterChips chips={chips} value={filters.category} onChange={setCategory} ariaLabel={t('library.categoryLabel')} size="sm" />
      </div>

      {results.failed && (
        <div role="alert" className={styles.section}>
          <p className={styles.error}>{t('library.error')}</p>
          <button type="button" className={styles.button} onClick={results.retry}>{t('library.retry')}</button>
        </div>
      )}

      {!results.failed && !results.loading && results.items.length === 0 && (
        filtered ? (
          <EmptyState
            title={t('library.emptyTitle')}
            description={t('library.emptyDescription')}
            actions={<button type="button" className={styles.button} onClick={clear}>{t('library.clear')}</button>}
          />
        ) : (
          <EmptyState title={t('library.freshTitle')} description={t('library.freshDescription')} />
        )
      )}

      {results.items.length > 0 && (
        <div className={styles.grid} aria-busy={results.loading}>
          {results.items.map((item) => <BriefItemCard key={item.id} item={item} />)}
        </div>
      )}

      {results.loading && <p className={styles.muted} role="status">{t('library.loading')}</p>}

      {results.hasMore && !results.loading && (
        <button type="button" className={styles.button} onClick={results.loadMore}>{t('library.loadMore')}</button>
      )}
    </main>
  );
}
