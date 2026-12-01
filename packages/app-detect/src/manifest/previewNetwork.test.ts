import { describe, expect, it } from 'vitest';
import { previewNetworkIssue } from './previewNetwork';

const granted = ['https://api.example.com', 'wss://live.example.com'];
const refused = (path: string) => ({ code: 'invalid-value', severity: 'error', path, detail: 'No preview network grant.' });

describe('previewNetworkIssue', () => {
  it('passes a manifest that requests no network', () => {
    expect(previewNetworkIssue({ version: 1 }, 'preview', granted)).toBeUndefined();
  });

  it('passes granted egress origins, case-insensitively', () => {
    expect(previewNetworkIssue({ egress: ['HTTPS://API.example.com', 'wss://live.example.com'] }, 'preview', granted)).toBeUndefined();
  });

  it('names the first ungranted or non-string egress entry', () => {
    expect(previewNetworkIssue({ egress: ['https://api.example.com', 'https://evil.example'] }, 'preview', granted)).toEqual(refused('egress.1'));
    expect(previewNetworkIssue({ egress: [42] }, 'preview', granted)).toEqual(refused('egress.0'));
  });

  it('refuses a non-array egress value', () => {
    expect(previewNetworkIssue({ egress: 'https://api.example.com' }, 'preview', granted)).toEqual(refused('egress'));
  });

  it('refuses host-side ingress proxies but allows an empty list', () => {
    expect(previewNetworkIssue({ ingress: { proxies: [{ path: '/x' }] } }, 'preview', granted)).toEqual(refused('ingress.proxies'));
    expect(previewNetworkIssue({ ingress: { proxies: 'all' } }, 'preview', granted)).toEqual(refused('ingress.proxies'));
    expect(previewNetworkIssue({ ingress: { proxies: [], routes: [] } }, 'preview', granted)).toBeUndefined();
  });

  it('checks only the active environment\'s overrides', () => {
    const manifest = {
      environments: {
        preview: { overrides: { egress: ['https://other.example'] } },
        production: { overrides: { egress: ['https://prod-only.example'] } },
      },
    };
    expect(previewNetworkIssue(manifest, 'preview', granted)).toEqual(refused('environments.preview.overrides.egress.0'));
    expect(previewNetworkIssue(manifest, 'staging', granted)).toBeUndefined();
  });

  it('tolerates missing or malformed environments', () => {
    expect(previewNetworkIssue({ environments: null }, 'preview', granted)).toBeUndefined();
    expect(previewNetworkIssue({ environments: { preview: null } }, 'preview', granted)).toBeUndefined();
    expect(previewNetworkIssue({ environments: { preview: { overrides: 'x' } } }, 'preview', granted)).toBeUndefined();
  });

  it('reports a root issue before an environment issue', () => {
    const manifest = { egress: ['https://evil.example'], environments: { preview: { overrides: { egress: ['https://also-evil.example'] } } } };
    expect(previewNetworkIssue(manifest, 'preview', granted)).toEqual(refused('egress.0'));
  });
});
