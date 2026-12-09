import { describe, expect, it } from 'vitest';
import { signOpaqueJwt } from '../../infrastructure/auth/JwtService';
import {
  mintContainerRunToken,
  QA_RUNNER_TOKEN_TYPE,
  readContainerRunToken,
  readTypedOpaqueToken,
  STAGE_SANDBOX_TOKEN_TYPE,
} from './containerRunTokens';
import { authorizeQaRunnerRequest, mintQaRunnerToken, QA_RUNNER_TOKEN_TTL_SECONDS } from '../qa/qaRunnerScope';
import { authorizeStageSandboxRequest } from '../marketplace/stageSandboxRunnerScope';

const ENV = { JWT_SECRET: 'unit-secret' } as never;
const bearer = (t: string) => `Bearer ${t}`;

describe('container run tokens', () => {
  it('round-trips tenant + run for the matching typ', async () => {
    const token = await mintContainerRunToken(ENV, QA_RUNNER_TOKEN_TYPE, { tenantId: 4, runId: 'e1' });
    expect(await readContainerRunToken(ENV, bearer(token), QA_RUNNER_TOKEN_TYPE)).toMatchObject({ xt: 4, rid: 'e1' });
  });

  it('carries no sub / tid / jti / aud — it can never be read as a session', async () => {
    const token = await mintContainerRunToken(ENV, QA_RUNNER_TOKEN_TYPE, { tenantId: 4, runId: 'e1' });
    const body = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'));
    expect(body).not.toHaveProperty('sub');
    expect(body).not.toHaveProperty('tid');
    expect(body).not.toHaveProperty('jti');
    expect(body).not.toHaveProperty('aud');
  });

  it('is null for another typ, a foreign secret, an expired token and garbage', async () => {
    const token = await mintContainerRunToken(ENV, QA_RUNNER_TOKEN_TYPE, { tenantId: 4, runId: 'e1' });
    expect(await readContainerRunToken(ENV, bearer(token), STAGE_SANDBOX_TOKEN_TYPE)).toBeNull();
    expect(await readContainerRunToken({ JWT_SECRET: 'other' } as never, bearer(token), QA_RUNNER_TOKEN_TYPE)).toBeNull();
    const expired = await signOpaqueJwt({ typ: QA_RUNNER_TOKEN_TYPE, xt: 4, rid: 'e1', exp: 100 }, 'unit-secret');
    expect(await readContainerRunToken(ENV, bearer(expired), QA_RUNNER_TOKEN_TYPE)).toBeNull();
    expect(await readContainerRunToken(ENV, 'Bearer nope', QA_RUNNER_TOKEN_TYPE)).toBeNull();
    expect(await readContainerRunToken(ENV, undefined, QA_RUNNER_TOKEN_TYPE)).toBeNull();
  });
});

describe('regression: runner scope matchers', () => {
  const claims = { typ: 'x', xt: 4, rid: 'e1', iat: 0, exp: 0 };
  const req = (method: string, path: string, body: unknown = null, rows: unknown[] = []) => ({
    method, path, claims, readJson: async () => body,
    db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }) } as never,
  });

  it('QA: allows only its own exploration id on each runner endpoint', async () => {
    expect(await authorizeQaRunnerRequest(req('PATCH', '/api/qa/explorations/e1'))).toBe(true);
    expect(await authorizeQaRunnerRequest(req('PATCH', '/api/qa/explorations/e2'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/qa/explorations/e1/findings'))).toBe(true);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/qa/explorations/e1/screenshot'))).toBe(true);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/qa/explorations/e2/findings'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/qa/explorations/claim', { explorationId: 'e1' }))).toBe(true);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/qa/explorations/claim', { explorationId: 'e2' }))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/qa/explorations/claim', {}))).toBe(false);
  });

  it('QA: the credential secret needs the exploration to own that credential', async () => {
    expect(await authorizeQaRunnerRequest(req('GET', '/api/qa/credentials/c1/secret', null, [{ status: 'running', credentialId: 'c1' }]))).toBe(true);
    expect(await authorizeQaRunnerRequest(req('GET', '/api/qa/credentials/c1/secret', null, []))).toBe(false);
  });

  it('QA: nothing else is allowed', async () => {
    expect(await authorizeQaRunnerRequest(req('GET', '/api/qa/flows'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('DELETE', '/api/qa/explorations/e1'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/qa/explorations'))).toBe(false);
  });

  it('Stage Sandbox: claim and report for its own run only', async () => {
    expect(await authorizeStageSandboxRequest(req('GET', '/api/stage-sandbox-runs/e1/claim'))).toBe(true);
    expect(await authorizeStageSandboxRequest(req('PATCH', '/api/stage-sandbox-runs/e1'))).toBe(true);
    expect(await authorizeStageSandboxRequest(req('GET', '/api/stage-sandbox-runs/e2/claim'))).toBe(false);
    expect(await authorizeStageSandboxRequest(req('PATCH', '/api/stage-sandbox-runs/e2'))).toBe(false);
    expect(await authorizeStageSandboxRequest(req('DELETE', '/api/stage-sandbox-runs/e1'))).toBe(false);
  });

  it('regression: the old listings-nested mount is no longer a run-token path', async () => {
    expect(await authorizeStageSandboxRequest(req('GET', '/api/creation-listings/sandbox/e1/claim'))).toBe(false);
    expect(await authorizeStageSandboxRequest(req('PATCH', '/api/creation-listings/sandbox/e1'))).toBe(false);
  });
});

describe('regression: readTypedOpaqueToken is the one reader', () => {
  it('returns the claims for the matching typ and null for every other case', async () => {
    const token = await mintContainerRunToken(ENV, QA_RUNNER_TOKEN_TYPE, { tenantId: 4, runId: 'e1' });
    expect(await readTypedOpaqueToken(ENV, bearer(token), QA_RUNNER_TOKEN_TYPE)).toMatchObject({ typ: QA_RUNNER_TOKEN_TYPE, xt: 4, rid: 'e1' });
    expect(await readTypedOpaqueToken(ENV, bearer(token), STAGE_SANDBOX_TOKEN_TYPE)).toBeNull();
    expect(await readTypedOpaqueToken(ENV, 'Bearer nope', QA_RUNNER_TOKEN_TYPE)).toBeNull();
    expect(await readTypedOpaqueToken(ENV, undefined, QA_RUNNER_TOKEN_TYPE)).toBeNull();
  });

  it('the QA runner token outlives the explorer worst case (90 minutes), the sandbox token stays one hour', async () => {
    const decode = (t: string) => JSON.parse(Buffer.from(t.split('.')[1]!, 'base64url').toString('utf8')) as { iat: number; exp: number };
    const qa = decode(await mintQaRunnerToken(ENV, { tenantId: 4, explorationId: 'e1' }));
    expect(qa.exp - qa.iat).toBe(QA_RUNNER_TOKEN_TTL_SECONDS);
    expect(QA_RUNNER_TOKEN_TTL_SECONDS).toBeGreaterThan(60 * 60);
    const stage = decode(await mintContainerRunToken(ENV, STAGE_SANDBOX_TOKEN_TYPE, { tenantId: 4, runId: 'r1' }));
    expect(stage.exp - stage.iat).toBe(60 * 60);
  });
});

describe('regression: run state is revocation (AUTH-G024)', () => {
  const claims = { typ: 'x', xt: 4, rid: 'e1', iat: 0, exp: 0 };
  const withRun = (method: string, path: string, run: Record<string, unknown> | null, body: unknown = null) => ({
    method, path, claims, readJson: async () => body,
    db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => (run ? [run] : []) }) }) }) } as never,
  });

  it('a finished run\'s token reaches nothing', async () => {
    for (const status of ['passed', 'failed', 'error']) {
      expect(await authorizeQaRunnerRequest(withRun('PATCH', '/api/qa/explorations/e1', { status }))).toBe(false);
      expect(await authorizeQaRunnerRequest(withRun('POST', '/api/qa/explorations/e1/findings', { status }))).toBe(false);
      expect(await authorizeQaRunnerRequest(withRun('POST', '/api/qa/explorations/e1/screenshot', { status }))).toBe(false);
      expect(await authorizeQaRunnerRequest(withRun('POST', '/api/qa/explorations/claim', { status }, { explorationId: 'e1' }))).toBe(false);
      expect(await authorizeQaRunnerRequest(withRun('GET', '/api/qa/credentials/c1/secret', { status, credentialId: 'c1' }))).toBe(false);
    }
  });

  it('only a running run takes writes; a queued run can only be claimed', async () => {
    expect(await authorizeQaRunnerRequest(withRun('PATCH', '/api/qa/explorations/e1', { status: 'running' }))).toBe(true);
    expect(await authorizeQaRunnerRequest(withRun('PATCH', '/api/qa/explorations/e1', { status: 'queued' }))).toBe(false);
    expect(await authorizeQaRunnerRequest(withRun('POST', '/api/qa/explorations/e1/findings', { status: 'queued' }))).toBe(false);
    expect(await authorizeQaRunnerRequest(withRun('POST', '/api/qa/explorations/claim', { status: 'queued' }, { explorationId: 'e1' }))).toBe(true);
    expect(await authorizeQaRunnerRequest(withRun('POST', '/api/qa/explorations/claim', { status: 'running' }, { explorationId: 'e1' }))).toBe(true);
  });

  it('the credential secret needs a running run that owns that credential', async () => {
    expect(await authorizeQaRunnerRequest(withRun('GET', '/api/qa/credentials/c1/secret', { status: 'running', credentialId: 'c1' }))).toBe(true);
    expect(await authorizeQaRunnerRequest(withRun('GET', '/api/qa/credentials/c1/secret', { status: 'running', credentialId: 'c2' }))).toBe(false);
    expect(await authorizeQaRunnerRequest(withRun('GET', '/api/qa/credentials/c1/secret', { status: 'running', credentialId: null }))).toBe(false);
  });
});

describe('regression: runner paths are anchored to their mount', () => {
  const claims = { typ: 'x', xt: 4, rid: 'e1', iat: 0, exp: 0 };
  const req = (method: string, path: string, body: unknown = null) => ({
    method, path, claims, readJson: async () => body,
    db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ status: 'running', credentialId: 'c1' }] }) }) }) } as never,
  });

  it('QA: a look-alike path under another prefix never matches', async () => {
    expect(await authorizeQaRunnerRequest(req('PATCH', '/api/other/explorations/e1'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('PATCH', '/x/api/qa/explorations/e1'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/other/explorations/e1/findings'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('GET', '/api/other/credentials/c1/secret'))).toBe(false);
    expect(await authorizeQaRunnerRequest(req('POST', '/api/other/explorations/claim', { explorationId: 'e1' }))).toBe(false);
  });

  it('Stage Sandbox: a look-alike path never matches', async () => {
    expect(await authorizeStageSandboxRequest(req('GET', '/api/other/sandbox/e1/claim'))).toBe(false);
    expect(await authorizeStageSandboxRequest(req('PATCH', '/x/api/stage-sandbox-runs/e1'))).toBe(false);
    expect(await authorizeStageSandboxRequest(req('PATCH', '/api/stage-sandbox-runs/e1'))).toBe(true);
  });
});
