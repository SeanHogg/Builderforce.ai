/** What a Canvas spec checks about work that has to reach the server: the role that may send it, that it arrived, and what the device holds. */

import { expect, type Page, type Request, type Response as PageResponse } from '@playwright/test';
import { apiUrl, type BfSession } from './bf';
import { TENANT_TOKEN_KEY } from './storageState';
import { canPushCanvasSync } from './workspaceRole';

/** A page that was just refused sends again on its 30 s timer, so a drain can take one timer and a round. */
export const DRAIN_TIMEOUT = 75_000;

/** A proof that work reaches the server cannot hold for a role the server refuses: fail at once and say so, never skip. */
export function requireSyncRole(session: BfSession | null): void {
  const role = session?.tenant.role ?? 'unknown';
  expect(canPushCanvasSync(role), `The QA account's role in workspace #${session?.tenant.id ?? 'unknown'} is "${role}". Canvas sync pushes need Contributor or `
    + 'higher (the server answers 403 destination_bind_forbidden). Set the repository variable BF_QA_TENANT_ID to a workspace where the account has that role.').toBe(true);
}

/** The open board's sync status in its header while work is owed ("Saved here · waiting to send · 3 changes waiting"). The rail's badge never counts. */
export const changesWaiting = (page: Page) => page.getByRole('status', { name: /\d+ changes? waiting/i });

/**
 * Call the API as the signed-in workspace, with the token the page holds now or a session's own.
 * Not `page.request`: its failures print the whole request, headers included.
 */
export async function workspaceFetch(from: Page | BfSession, path: string, init: { method?: string; data?: unknown } = {}): Promise<Response> {
  const token = 'tenantToken' in from ? from.tenantToken : await from.evaluate((key) => localStorage.getItem(key), TENANT_TOKEN_KEY);
  return fetch(`${apiUrl()}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(init.data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(init.data === undefined ? {} : { body: JSON.stringify(init.data) }),
    signal: AbortSignal.timeout(30_000),
  });
}

/** For an `expect.poll` callback, which ends the wait if it throws: a failed request is read as its reason, so the poll asks again. */
export async function orRequestFailed<T>(read: () => Promise<T>): Promise<T | string> {
  try {
    return await read();
  } catch (error) {
    return `request failed: ${error instanceof Error ? error.name : typeof error}`;
  }
}

/** The ids of the workspace's boards with exactly this title, from the server's own list (most recent first). */
export async function serverBoardsTitled(page: Page, title: string): Promise<string[]> {
  const response = await workspaceFetch(page, '/api/creation-sessions?status=active&offset=0&limit=100');
  expect(response.ok, `the session list answered ${response.status}`).toBe(true);
  const { sessions } = await response.json() as { sessions: { id: string; title: string }[] };
  return sessions.filter((session) => session.title === title).map((session) => session.id);
}

/** What the page pushes from now on, one line a request: the kinds of event, and how each was answered. Never a header or a payload. */
function watchPushes(page: Page): { stop(): string } {
  const from = Date.now();
  const at = () => `${((Date.now() - from) / 1000).toFixed(1)} s`;
  const lines = new Map<Request, string>();
  const isPush = (request: Request) => request.method() === 'POST' && request.url().endsWith('/api/sync/v1/push');
  const sent = (request: Request) => {
    if (!isPush(request)) return;
    const { events = [] } = (request.postDataJSON() ?? {}) as { events?: { entityType: string; operation: string }[] };
    lines.set(request, `${at()}: sent ${events.map(({ entityType, operation }) => `${entityType} ${operation}`).join(', ') || 'nothing'}`);
  };
  const say = (request: Request, what: string) => lines.set(request, `${lines.get(request) ?? 'sent earlier'}; ${at()}: ${what}`);
  const answered = async (response: PageResponse) => {
    if (!isPush(response.request())) return;
    const receipts = await orRequestFailed(async () => ((await response.json()) as { receipts?: { status: string; detail?: string }[] }).receipts ?? []);
    say(response.request(), `HTTP ${response.status()} ${typeof receipts === 'string' ? receipts : receipts.map(({ status, detail }) => (detail ? `${status} (${detail})` : status)).join(', ')}`);
  };
  const failed = (request: Request) => { if (isPush(request)) say(request, request.failure()?.errorText ?? 'failed'); };
  page.on('request', sent).on('response', answered).on('requestfailed', failed);
  return {
    stop() {
      page.off('request', sent).off('response', answered).off('requestfailed', failed);
      return [...lines.values()].join('\n') || 'none';
    },
  };
}

/** The server has the board under this title, and the header owes nothing. "Saved" alone is also what a page shows before its first count. */
export async function expectDrained(page: Page, boardId: string, title: string): Promise<void> {
  const pushes = watchPushes(page);
  try {
    await expect.poll(() => orRequestFailed(async () => {
      const response = await workspaceFetch(page, `/api/creation-sessions/${boardId}`);
      return response.ok ? (await response.json() as { session: { title: string } }).session.title : `HTTP ${response.status}`;
    }), { timeout: DRAIN_TIMEOUT }).toBe(title);
    await expect(page.getByRole('status', { name: 'Saved', exact: true })).toBeVisible({ timeout: DRAIN_TIMEOUT });
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n\nPushes while it waited:\n${pushes.stop()}`, { cause: error });
  } finally {
    pushes.stop();
  }
}

/** The boards this device's replica holds, read from the store itself. */
export function heldBoardIds(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const name = 'builderforce-local-first';
    // Opening a store that is not there yet would create an empty one under the product.
    if (!(await indexedDB.databases()).some((database) => database.name === name)) return [];
    return new Promise<string[]>((resolve, reject) => {
      const open = indexedDB.open(name);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        let rows: IDBRequest;
        try {
          rows = open.result.transaction('snapshots').objectStore('snapshots').getAll();
        } catch (error) {
          // The store is not there yet. Thrown from an event handler, this would leave the promise waiting for ever.
          open.result.close();
          reject(error);
          return;
        }
        rows.onerror = () => { open.result.close(); reject(rows.error); };
        rows.onsuccess = () => {
          open.result.close();
          const snapshots = rows.result as { value: { records: { entityType: string; id: string; deletedAt?: string }[] } }[];
          resolve(snapshots.flatMap(({ value }) => value.records).filter((record) => record.entityType === 'canvas-board' && !record.deletedAt).map((record) => record.id));
        };
      };
    });
  });
}
