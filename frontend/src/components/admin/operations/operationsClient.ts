/**
 * Typed client for the SuperAdmin Operations API (`/api/admin/operations`).
 *
 * Reuses the admin fetch helper (`adminRequest`: Web JWT, error normalisation) the
 * other admin clients use, so there is one transport. The shapes come from the shared
 * operations contract package.
 */
import { adminRequest } from '@/lib/apiClient';
import type {
  MarginOverview,
  OperationGroup,
  OperationRunResult,
  OperationsOverview,
  OperationView,
} from '@builderforce/operations-contract';

/** The contract types are defined ONCE in `@builderforce/operations-contract`; the panel files import them from here. */
export type {
  MarginOverview,
  MarginPlanLine,
  OperationGroup,
  OperationLastRun,
  OperationMode,
  OperationRunResult,
  OperationsIndicators,
  OperationsOverview,
  OperationView,
} from '@builderforce/operations-contract';

const BASE = '/api/admin/operations';

export const operationsApi = {
  overview: (): Promise<OperationsOverview> => adminRequest<OperationsOverview>(BASE),

  margin: (): Promise<MarginOverview> => adminRequest<MarginOverview>(`${BASE}/margin`),

  /** One operation. `confirm` is required by the API for operations that `dispatches`. */
  run: (key: string, body: { trigger?: 'manual' | 'group'; confirm?: boolean } = {}): Promise<OperationRunResult> =>
    adminRequest<OperationRunResult>(`${BASE}/${encodeURIComponent(key)}/run`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  setEnabled: (key: string, enabled: boolean): Promise<OperationView> =>
    adminRequest<OperationView>(`${BASE}/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
};
