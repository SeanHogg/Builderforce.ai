/**
 * Superadmin feature demand client — who asked for a platform feature that is not built yet
 * (custom domains first, HOST-G016). Mirrors `api/src/application/marketing/featureInterest.ts`;
 * spread into `adminApi`.
 */

import { adminRequest } from './apiClient';

export interface AdminFeatureDemandTotal {
  feature: string;
  /** Distinct people (account emails) who asked. */
  people: number;
  /** Distinct workspaces they asked from. */
  workspaces: number;
  firstAt: string | null;
  lastAt: string | null;
}

export interface AdminFeatureDemandRow {
  id: number;
  feature: string;
  tenantId: number | null;
  tenantName: string | null;
  email: string;
  /** Where the ask came from, e.g. `project:42`. */
  source: string | null;
  createdAt: string;
}

export interface AdminFeatureDemand {
  features: AdminFeatureDemandTotal[];
  rows: AdminFeatureDemandRow[];
}

export const adminFeatureDemandApi = {
  async featureDemand(): Promise<AdminFeatureDemand> {
    return adminRequest<AdminFeatureDemand>('/api/admin/feature-demand');
  },
};
