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
    const cause = developerRefusal();
    const error = await refusingJson(cause).importDataset({ projectId: 1, name: 'c', examples: [] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect(error).toMatchObject({ code: 'roleRequired', cause });
  });

  it('regression: updateTrainingJob maps the role refusal to roleRequired', async () => {
    const error = await refusingJson(developerRefusal()).updateTrainingJob('job-1', { status: 'running' }).catch((e: unknown) => e);
    expect(isRoleRequiredError(error)).toBe(true);
  });

  it('regression: generateDataset maps a streamed role refusal to roleRequired, not datasetGenerationFailed (403)', async () => {
    const client = clientWith({ stream: async () => jsonBody(403, { error: 'Requires at least', code: 'role_required', details: { requiredRole: 'developer' } }) });
    const error = await client.generateDataset(1, 'answer support tickets', 'corpus').catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'roleRequired' });
    expect((error as Error).message).not.toContain('403');
  });

  it('regression: generateDataset maps a thrown role refusal (the VS Code transport) to roleRequired', async () => {
    const client = clientWith({ stream: async () => { throw developerRefusal(); } });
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

  it('regression: a code-less 403 is NOT roleRequired — it rethrows as the transport threw it', async () => {
    const bare = transportError(403);
    await expect(refusingRole(Promise.reject(bare))).rejects.toBe(bare);
    const streamed = clientWith({ stream: async () => new Response('Forbidden', { status: 403 }) });
    await expect(streamed.generateDataset(1, 'p', 'n')).rejects.toMatchObject({ code: 'datasetGenerationFailed', detail: 403 });
  });

  it('regression: a role_required 403 naming no requiredRole is NOT roleRequired', async () => {
    const unnamed = transportError(403, 'role_required');
    await expect(refusingRole(Promise.reject(unnamed))).rejects.toBe(unnamed);
  });

  it('regression: a Manager refusal is not mapped to the Developer sentence', async () => {
    const manager = transportError(403, 'role_required', { requiredRole: 'manager' });
    const error = await refusingRole(Promise.reject(manager)).catch((e: unknown) => e);
    expect(error).toBe(manager);
    expect(isRoleRequiredError(error)).toBe(false);
    const streamed = clientWith({ stream: async () => jsonBody(403, { error: 'manager role required', code: 'role_required', details: { requiredRole: 'manager' } }) });
    const streamedError = await streamed.generateDataset(1, 'p', 'n').catch((e: unknown) => e);
    expect(streamedError).toMatchObject({ code: 'datasetGenerationFailed', detail: 403, serverCode: 'role_required', serverDetails: { requiredRole: 'manager' } });
  });

  it('regression: streamFailure carries the server code AND details on the StudioError', async () => {
    const client = clientWith({ stream: async () => jsonBody(403, { error: 'x', code: 'role_required', details: { requiredRole: 'developer' } }) });
    const error = await client.generateDataset(1, 'p', 'n').catch((e: unknown) => e);
    expect((error as { cause?: unknown }).cause).toMatchObject({ status: 403, serverCode: 'role_required', serverDetails: { requiredRole: 'developer' } });
  });

  it('isRoleRequiredError is true only for the roleRequired StudioError', () => {
    expect(isRoleRequiredError(new StudioError('roleRequired'))).toBe(true);
    expect(isRoleRequiredError(new StudioError('datasetGenerationFailed', 403))).toBe(false);
    expect(isRoleRequiredError(developerRefusal())).toBe(false);
  });
});
