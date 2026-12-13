import { describe, expect, it } from 'vitest';
import type { ServiceSnapshot } from '@seanhogg/builderforce-webcontainers/app';
import { toRunService } from './browserRunSession';

const snapshot = (over: Partial<ServiceSnapshot>): ServiceSnapshot =>
  ({ id: 'web', type: 'application', runtime: 'node', role: 'frontend', state: 'running', port: 5173, url: 'https://p/', restarts: 0, ...over }) as ServiceSnapshot;

describe('toRunService', () => {
  it('regression: carries the role and the preview flag, so the Studio can pick the website', () => {
    expect(toRunService(snapshot({ preview: true }))).toMatchObject({ role: 'frontend', preview: true });
    expect(toRunService(snapshot({ role: 'backend' }))).toMatchObject({ role: 'backend' });
    expect(toRunService(snapshot({})).preview).toBeUndefined();
  });
});
