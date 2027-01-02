import type React from 'react';
import type { BulkSkipReason } from '@builderforce/interaction-contract';

/**
 * Collection types — the shared Page/Bulk contract of PRD 47 §3.3.
 *
 * `BulkSkipReason` is the contract's own (`@builderforce/interaction-contract`).
 * The others mirror `packages/interaction-contract/src/api/collection.ts`, and the
 * two copies must stay the same until these come from there too.
 */

export const PAGE_SIZES = [50, 100, 250] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const BULK_MAX = 1000;
export const DEFAULT_PAGE_SIZE: PageSize = 50;

export interface PageQuery {
  page: number;
  pageSize: PageSize;
  sort: string;
  dir: 'asc' | 'desc';
  archived: 'exclude' | 'only' | 'all';
  q?: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  dir: 'asc' | 'desc';
}

export type BulkAction = 'delete' | 'archive' | 'restore' | 'merge';

export interface BulkRequest {
  action: BulkAction;
  ids: string[];
  targetId?: string;
  dryRun?: boolean;
}

export type { BulkSkipReason };

export interface BulkResult {
  action: BulkAction;
  succeeded: string[];
  skipped: { id: string; reason: BulkSkipReason }[];
  preview?: Record<string, number>;
  /** A merge that can be taken back: names each one, in the order they were made. */
  mergeIds?: string[];
  /** A merge with `dryRun`: who will not see the merged record. */
  leftOut?: { id: string; name: string | null }[];
}
