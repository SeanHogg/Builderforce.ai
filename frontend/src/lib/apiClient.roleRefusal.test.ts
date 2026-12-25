// @vitest-environment jsdom
/**
 * A Developer-role refusal (`403 { code: 'role_required', details: { requiredRole: 'developer' } }`)
 * reaches the person as the localized `common.requiresDeveloperRole` — in the global toast AND in
 * the thrown error — decided once, in the transport. The thrown error keeps its status and the
 * server's own answer as its `cause`. Every other 403, and every 500, is told exactly as before.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_ERROR_EVENT, type ApiErrorEvent } from './errors/apiErrorEvent';

const GERMAN_ROLE = 'Erfordert die Rolle „Entwickler“';

vi.mock('./auth', () => ({
  AUTH_API_URL: 'https://api.builderforce.test',
  checkUnauthorizedAndRedirect: vi.fn(),
  getStoredTenantToken: vi.fn(() => 'tenant-token'),
  getStoredWebToken: vi.fn(() => null),
}));
vi.mock('@/i18n/config', () => ({
  DEFAULT_LOCALE: 'en',
  LOCALE_HEADER: 'X-BuilderForce-Locale',
  readLocaleCookie: vi.fn(() => 'de'),
}));
const catalog = vi.hoisted(() => ({ loadCatalog: vi.fn(async () => ({ common: {
  requiresDeveloperRole: 'Erfordert die Rolle „Entwickler“',
  requiresManagerRole: 'Erfordert die Rolle „Manager“',
  requiresOwnerRole: 'Erfordert die Rolle „Eigentümer“',
} })) }));
vi.mock('@/i18n/catalog', () => catalog);

import { ApiRequestError, apiRequest } from './apiClient';

const SERVER_TEXT = "Requires at least 'developer' role, caller has 'viewer'";

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function failWith(response: Response): Promise<{ error: ApiRequestError; toasts: ApiErrorEvent[] }> {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
  const toasts: ApiErrorEvent[] = [];
  const onToast = (event: Event) => { toasts.push((event as CustomEvent<ApiErrorEvent>).detail); };
  window.addEventListener(API_ERROR_EVENT, onToast);
  try {
    const error = await apiRequest('/api/ide/projects/4/import', { method: 'POST' }).catch((e: unknown) => e);
    return { error: error as ApiRequestError, toasts };
  } finally {
    window.removeEventListener(API_ERROR_EVENT, onToast);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  catalog.loadCatalog.mockClear();
});

describe('the transport tells a Developer-role refusal once', () => {
  it('regression: a role 403 toasts and throws the localized role sentence, never the server text', async () => {
    const { error, toasts } = await failWith(answer(403, { error: SERVER_TEXT, code: 'role_required', details: { requiredRole: 'developer' } }));

    expect(toasts).toHaveLength(1);
    expect(toasts[0]!.message).toBe(GERMAN_ROLE);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error.message).toBe(GERMAN_ROLE);
    expect(error.status).toBe(403);
    expect(error.code).toBe('role_required');
    expect(catalog.loadCatalog).toHaveBeenCalledWith('de');
  });

  it('regression: the server\'s own answer is kept as the cause', async () => {
    const { error } = await failWith(answer(403, { error: SERVER_TEXT, code: 'role_required', details: { requiredRole: 'developer' } }));
    expect(error.cause).toBeInstanceOf(ApiRequestError);
    expect((error.cause as ApiRequestError).message).toBe(SERVER_TEXT);
    expect((error.cause as ApiRequestError).status).toBe(403);
  });

  it('regression: a 403 without the role code keeps the server text in the toast and the error', async () => {
    const { error, toasts } = await failWith(answer(403, { error: 'Project belongs to another workspace' }));
    expect(toasts[0]!.message).toBe('Project belongs to another workspace');
    expect(error.message).toBe('Project belongs to another workspace');
    expect(error.cause).toBeUndefined();
    expect(catalog.loadCatalog).not.toHaveBeenCalled();
  });

  it('regression: a role 403 for a MANAGER gate toasts and throws the localized Manager sentence, keeping the server text as cause', async () => {
    const { error, toasts } = await failWith(answer(403, { error: "Requires at least 'manager' role", code: 'role_required', details: { requiredRole: 'manager' } }));
    expect(toasts[0]!.message).toBe('Erfordert die Rolle „Manager“');
    expect(error.message).toBe('Erfordert die Rolle „Manager“');
    expect(error.message).not.toBe(GERMAN_ROLE);
    expect((error.cause as ApiRequestError).message).toBe("Requires at least 'manager' role");
  });

  it('regression: a role 403 for an OWNER gate is told as the localized Owner sentence', async () => {
    const { error, toasts } = await failWith(answer(403, { error: "Requires at least 'owner' role", code: 'role_required', details: { requiredRole: 'owner' } }));
    expect(toasts[0]!.message).toBe('Erfordert die Rolle „Eigentümer“');
    expect(error.message).toBe('Erfordert die Rolle „Eigentümer“');
  });

  it('regression: a role_required 403 naming no role keeps the server text', async () => {
    const { error } = await failWith(answer(403, { error: 'refused', code: 'role_required' }));
    expect(error.message).toBe('refused');
    expect(catalog.loadCatalog).not.toHaveBeenCalled();
  });

  it('regression: a 500 is unchanged', async () => {
    const { error, toasts } = await failWith(answer(500, { error: 'Something went wrong on our side. Reference: abc123def456' }));
    expect(toasts[0]!.message).toBe('Something went wrong on our side. Reference: abc123def456');
    expect(error.message).toBe('Something went wrong on our side. Reference: abc123def456');
    expect(error.status).toBe(500);
    expect(catalog.loadCatalog).not.toHaveBeenCalled();
  });
});
