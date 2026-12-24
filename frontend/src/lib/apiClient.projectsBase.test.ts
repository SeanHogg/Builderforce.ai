// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./auth', () => ({
  AUTH_API_URL: 'https://api.builderforce.test',
  checkUnauthorizedAndRedirect: vi.fn(),
  getStoredTenantToken: vi.fn(() => 'tenant-token'),
  getStoredWebToken: vi.fn(() => null),
}));

vi.mock('@/i18n/config', () => ({
  LOCALE_HEADER: 'X-BuilderForce-Locale',
  readLocaleCookie: vi.fn(() => 'en'),
}));

// The real client, except the one request `fetchFiles` makes: the test reads the path it asks for.
vi.mock('./apiClient', async (importOriginal) => ({ ...(await importOriginal<typeof import('./apiClient')>()), apiRequest: vi.fn(async () => []) }));

import * as apiClient from './apiClient';
import { fetchFiles } from './api';
import { ideProjectBase } from './ideRepoApi';

// The standalone `worker/` package is retired: worker.builderforce.ai answers as the API, and no
// deploy sets NEXT_PUBLIC_WORKER_URL. Projects and IDE files ALWAYS go to the API, whatever the env says.

describe('regression: project and IDE-file calls always use the API', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('getProjectsBaseUrl is the API base even when NEXT_PUBLIC_WORKER_URL is set', () => {
    vi.stubEnv('NEXT_PUBLIC_WORKER_URL', 'https://worker.builderforce.test');
    expect(apiClient.getProjectsBaseUrl()).toBe('https://api.builderforce.test');
    expect(apiClient.getProjectsBaseUrl()).toBe(apiClient.getApiBaseUrl());
  });

  it('IDE file and repo paths use the API /api/ide shape even when NEXT_PUBLIC_WORKER_URL is set', async () => {
    vi.stubEnv('NEXT_PUBLIC_WORKER_URL', 'https://worker.builderforce.test');
    await fetchFiles(42);
    expect(vi.mocked(apiClient.apiRequest).mock.calls.at(-1)![0]).toBe('/api/ide/projects/42/files');
    expect(ideProjectBase(42)).toBe('/api/ide/projects/42');
  });

  it('the worker-routing switches are gone from the client', () => {
    expect('getWorkerUrl' in apiClient).toBe(false);
    expect('isWorkerForFiles' in apiClient).toBe(false);
  });
});
