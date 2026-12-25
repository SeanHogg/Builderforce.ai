import { describe, expect, it, vi } from 'vitest';
import { createModelStudioClient } from './client';
import { StudioError, isRoleRequiredError, refusingRole } from './studioError';

/**
 * The three Developer writes that used to surface the server's raw 403 — importing a canvas
 * corpus, generating a dataset and updating a training job — read as `roleRequired`, like their
 * siblings. A 403 the server names with ANOTHER code keeps its own failure.
 */

const transportError = (status: number, code?: string, details?: unknown) =>
  Object.assign(new Error(`Requires at least 'developer' role, caller has 'viewer'`), { status, ...(code ? { code } : {}), ...(details ? { details } : {}) });

/** The server's real Developer refusal as a thrown transport error: the code AND the role it names. */
const developerRefusal = () => transportError(403, 'role_required', { requiredRole: 'developer' });

const jsonBody = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function clientWith(transport: { json?: () => Promise<never>; stream?: () => Promise<Response> }) {
  return createModelStudioClient({
    transport: { json: vi.fn(), text: vi.fn(), stream: vi.fn(), reportError: vi.fn(), ...transport },
    filenameFromResponse: (_res: Response, fallback: string) => fallback,
  } as never);
}

const refusingJson = (error: Error) => clientWith({ json: async () => { throw error; } });

describe('the three Developer writes', () => {
  it('regression: importDataset maps the role refusal to roleRequired, keeping it as the cause', async () => {
    const cause = transportError(403, 'role_required');
    const error = await refusingJson(cause).importDataset({ projectId: 1, name: 'c', examples: [] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect(error).toMatchObject({ code: 'roleRequired', cause });
  });

  it('regression: updateTrainingJob maps the role refusal to roleRequired', async () => {
    const error = await refusingJson(transportError(403, 'role_required')).updateTrainingJob('job-1', { status: 'running' }).catch((e: unknown) => e);
    expect(isRoleRequiredError(error)).toBe(true);
  });

  it('regression: generateDataset maps a streamed role refusal to roleRequired, not datasetGenerationFailed (403)', async () => {
    const client = clientWith({ stream: async () => jsonBody(403, { error: 'Requires at least', code: 'role_required', details: { requiredRole: 'developer' } }) });
    const error = await client.generateDataset(1, 'answer support tickets', 'corpus').catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'roleRequired' });
    expect((error as Error).message).not.toContain('403');
  });

  it('regression: generateDataset maps a thrown role refusal (the VS Code transport) to roleRequired', async () => {
    const client = clientWith({ stream: async () => { throw transportError(403, 'role_required'); } });
    await expect(client.generateDataset(1, 'p', 'n')).rejects.toMatchObject({ code: 'roleRequired' });
  });

  it('regression: another generate failure keeps datasetGenerationFailed with its status', async () => {
    const client = clientWith({ stream: async () => jsonBody(502, { error: 'upstream' }) });
    await expect(client.generateDataset(1, 'p', 'n')).rejects.toMatchObject({ code: 'datasetGenerationFailed', detail: 502 });
  });

  it('regression: a 403 naming another code is NOT a role refusal', async () => {
    const governance = transportError(403, 'dataset_use_refused');
    await expect(refusingJson(governance).importDataset({ projectId: 1, name: 'c', examples: [] })).rejects.toBe(governance);
    const streamed = clientWith({ stream: async () => jsonBody(403, { error: 'refused', code: 'dataset_use_refused' }) });
    await expect(streamed.generateDataset(1, 'p', 'n')).rejects.toMatchObject({ code: 'datasetGenerationFailed', detail: 403 });
  });

  it('regression: a bare 403 (an API that names no code) is still the role gate these calls sit behind', async () => {
    await expect(refusingRole(Promise.reject(transportError(403)))).rejects.toMatchObject({ code: 'roleRequired' });
  });

  it('isRoleRequiredError is true only for the roleRequired StudioError', () => {
    expect(isRoleRequiredError(new StudioError('roleRequired'))).toBe(true);
    expect(isRoleRequiredError(new StudioError('datasetGenerationFailed', 403))).toBe(false);
    expect(isRoleRequiredError(transportError(403, 'role_required'))).toBe(false);
  });
});
