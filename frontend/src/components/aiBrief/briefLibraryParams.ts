import { isRadarCategory, type RadarCategory } from '@builderforce/ai-brief-contract';

/** The library's whole filter state — it lives in the URL (`?q=&category=`), so a search is a link. */
export interface BriefLibraryFilters {
  q: string;
  category: RadarCategory | '';
}

/** Read the filters from a query string; an unknown category is dropped, not trusted. */
export function readLibraryFilters(params: URLSearchParams): BriefLibraryFilters {
  const category = params.get('category') ?? '';
  return { q: params.get('q') ?? '', category: isRadarCategory(category) ? category : '' };
}

/** The query string (no leading `?`) for a set of filters; empty values are omitted. */
export function libraryFiltersToQuery(filters: BriefLibraryFilters): string {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.category) params.set('category', filters.category);
  return params.toString();
}

/** The href to navigate to for a set of filters on `pathname`. */
export function libraryHref(pathname: string, filters: BriefLibraryFilters): string {
  const qs = libraryFiltersToQuery(filters);
  return qs ? `${pathname}?${qs}` : pathname;
}
