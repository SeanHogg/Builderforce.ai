/**
 * Board connections client (`/api/board-connections`). Its own module rather than a
 * section of `builderforceApi.ts`, which is capped by the frontend architecture ratchet.
 */

import { request, type BoardConnection, type BoardProviderMeta, type CreateBoardConnectionBody } from './builderforceApi';

export const boardConnectionsApi = {
  list: (projectId?: number): Promise<BoardConnection[]> => {
    const q = projectId != null ? `?projectId=${projectId}` : '';
    return request<{ connections: BoardConnection[] }>(`/api/board-connections${q}`).then((r) => r.connections ?? []);
  },

  get: (id: string): Promise<BoardConnection> =>
    request(`/api/board-connections/${id}`),

  create: (body: CreateBoardConnectionBody): Promise<BoardConnection> =>
    request('/api/board-connections', { method: 'POST', body: JSON.stringify(body) }),

  update: (id: string, body: Partial<Omit<CreateBoardConnectionBody, 'projectId'>> & { status?: string }): Promise<BoardConnection> =>
    request(`/api/board-connections/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),

  remove: (id: string): Promise<void> =>
    request<void>(`/api/board-connections/${id}`, { method: 'DELETE' }),

  /** Kick off (or re-run) a sync for this connection. */
  sync: (id: string): Promise<{ result: unknown }> =>
    request(`/api/board-connections/${id}/sync`, { method: 'POST' }),
  /** "Sync now" for every active board connection of the workspace (the tenant-scoped `board-sync` operation). */
  syncAll: (): Promise<{ ok: boolean; summary: string | null }> =>
    request('/api/board-connections/sync-now', { method: 'POST' }),

  links: (id: string) =>
    request<{ links: unknown[] }>(`/api/board-connections/${id}/links`).then((r) => r.links ?? []),

  /** The connectable-board catalog (single source of truth for the gallery). */
  providers: (): Promise<BoardProviderMeta[]> =>
    request<{ providers: BoardProviderMeta[] }>(`/api/board-connections/providers`).then((r) => r.providers ?? []),
};
