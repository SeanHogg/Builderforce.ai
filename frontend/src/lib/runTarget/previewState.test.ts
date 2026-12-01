import { describe, expect, it, vi } from 'vitest';
import type { ApplicationSpec } from '@seanhogg/builderforce-webcontainers/app';
import type { VirtualFileSystem } from '@seanhogg/builderforce-webcontainers-core';
import { prepareDurableScratch } from './previewState';

type Service = ApplicationSpec['services'][number];
const service = (fields: Partial<Service>) => ({ runtime: 'node', type: 'application', command: 'node', args: [], ...fields }) as Service;

describe('prepareDurableScratch', () => {
  it('points every application at a scratch folder inside its own project mount', () => {
    const fs = { mkdir: vi.fn() } as unknown as VirtualFileSystem;
    const spec: ApplicationSpec = {
      projectId: '7',
      services: [
        service({ id: 'web', env: { KEEP: '1' } }),
        service({ id: 'api', root: './api' }),
        service({ id: 'db', type: 'database', runtime: 'pglite' }),
      ],
    };
    const prepared = prepareDurableScratch(spec, '/home/project/', fs);
    expect(fs.mkdir).toHaveBeenCalledWith('/.builderforce-runtime-tmp');
    expect(fs.mkdir).toHaveBeenCalledWith('/api/.builderforce-runtime-tmp');
    expect(fs.mkdir).toHaveBeenCalledTimes(2);
    const scratch = '/home/project/.builderforce-runtime-tmp';
    expect(prepared.services[0]!.env).toEqual({ KEEP: '1', TMPDIR: scratch, TEMP: scratch, TMP: scratch });
    expect(prepared.services[1]!.env).toMatchObject({ TMPDIR: '/home/project/api/.builderforce-runtime-tmp' });
    expect(prepared.services[2]).toBe(spec.services[2]);
    // The admitted spec itself is not mutated.
    expect(spec.services[0]!.env).toEqual({ KEEP: '1' });
  });
});
