/**
 * @vitest-environment jsdom
 *
 * The one question every guest gate asks: is there a readable workspace?
 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSampleWorkspace } from './useSampleWorkspace';

const viewer = { ready: true, hasTenant: false, tenantId: null as string | null };
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => viewer }));

beforeEach(() => {
  viewer.ready = true;
  viewer.hasTenant = false;
  viewer.tenantId = null;
});

const read = () => renderHook(() => useSampleWorkspace()).result.current;

describe('useSampleWorkspace', () => {
  it('reports no workspace to a signed-out visitor', () => {
    expect(read()).toEqual({ ready: true, signedIn: false });
  });

  it('reports a workspace to somebody who has one', () => {
    viewer.hasTenant = true;
    viewer.tenantId = '7';
    expect(read()).toEqual({ ready: true, signedIn: true });
  });

  it('claims nothing until the session has been read off the device', () => {
    viewer.ready = false;
    expect(read()).toEqual({ ready: false, signedIn: false });
  });
});
