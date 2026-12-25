import { describe, expect, it, vi } from 'vitest';
import { roleRefusalFields } from '@builderforce/tenant-role';
import { createModelStudioClient } from './client';
import { studioErrorText } from './host/ModelStudioHost';
import { StudioError, refusingRole, studioErrorKey } from './studioError';

/** A Viewer's 403 on a Developer action reads as the app's one localized role sentence, never the server's raw words. */

/** The server's real Developer refusal body (code + required role) on a thrown transport error of `status`. */
const refused = (status: number) => Object.assign(new Error('Forbidden: insufficient role'), { status, ...roleRefusalFields('developer') });
const developerRefusalBody = JSON.stringify({ error: 'Forbidden: insufficient role', ...roleRefusalFields('developer') });

function clientRefusing(error: Error) {
  const transport = {
    json: vi.fn(async () => { throw error; }),
    text: vi.fn(),
    stream: vi.fn(),
    reportError: vi.fn(),
  };
  return createModelStudioClient({ transport, filenameFromResponse: (_res: Response, fallback: string) => fallback } as never);
}

describe('roleRequired', () => {
  it('regression: a 403 from evaluateArtifact shows the role message, not the raw server error', async () => {
    const error = await clientRefusing(refused(403)).evaluateArtifact('art-1', 'ds-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect(error).toMatchObject({ code: 'roleRequired' });

    const t = vi.fn((key: string) => `t:${key}`);
    const text = studioErrorText({ t, errorText: () => 'raw' })(error);
    expect(text).toBe('t:common.requiresDeveloperRole');
    expect(text).not.toContain('Forbidden');
  });

  it('regression: another failure of evaluateArtifact is passed through unchanged', async () => {
    const original = refused(500);
    await expect(clientRefusing(original).evaluateArtifact('art-1', 'ds-1')).rejects.toBe(original);
  });

  it('regression: a 403 from registerArtifact maps to the roleRequired StudioError', async () => {
    const cause = refused(403);
    const error = await clientRefusing(cause).registerArtifact('bot', 'art-1', 'ds-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StudioError);
    expect(error).toMatchObject({ code: 'roleRequired', cause });
  });

  it('regression: every other Developer-only call maps its 403 to roleRequired', async () => {
    const client = clientRefusing(refused(403));
    const calls: Array<() => Promise<unknown>> = [
      () => client.createTrainingJob({} as never),
      () => client.evaluateModel('job-1'),
      () => client.uploadJobArtifact('job-1', { model: new ArrayBuffer(1), tokenizer: { vocab: {}, merges: [] } }),
      () => client.buildDataset({} as never),
      () => client.publishEvermindModel({ model: new ArrayBuffer(1) } as never),
      () => client.rollbackPublishedEvermindModel('bot', { targetSlug: 'bot-v1' }),
    ];
    for (const call of calls) await expect(call()).rejects.toMatchObject({ code: 'roleRequired' });
  });

  it('regression: a 403 notebook answer maps to roleRequired; another refusal keeps trainingNotebookFailed', async () => {
    const answering = (status: number) => createModelStudioClient({
      transport: { json: vi.fn(), text: vi.fn(), stream: vi.fn(async () => new Response(developerRefusalBody, { status })), reportError: vi.fn() },
      filenameFromResponse: (_res: Response, fallback: string) => fallback,
    } as never);
    await expect(answering(403).trainingNotebook('job-1', [])).rejects.toMatchObject({ code: 'roleRequired' });
    await expect(answering(422).trainingNotebook('job-1', [])).rejects.toMatchObject({ code: 'trainingNotebookFailed', detail: 422 });
  });

  it('refusingRole keeps the refusal as the cause, and resolves a success as is', async () => {
    const cause = refused(403);
    const error = await refusingRole(Promise.reject(cause)).catch((e: unknown) => e);
    expect((error as { cause?: unknown }).cause).toBe(cause);
    await expect(refusingRole(Promise.resolve(7))).resolves.toBe(7);
  });

  it('studioErrorKey reuses the shared role sentence and keeps every other code in modelStudio.errors', () => {
    expect(studioErrorKey(new StudioError('roleRequired'))).toBe('common.requiresDeveloperRole');
    expect(studioErrorKey(new StudioError('artifactPathUnsafe', 'x'))).toBe('modelStudio.errors.artifactPathUnsafe');
  });
});
