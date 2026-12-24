// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { ModelStudioRoleFrame } from '../../../src/panels/bridgeProtocol';
import { ModelStudioHostProvider, useStudioRoleGate, type ModelStudioHost } from '../../../../../packages/model-studio/src/host/ModelStudioHost';
import { createModelStudioRoleStore, useModelStudioRole, type ModelStudioRoleStore } from './modelStudioRole';

// The bridge calls `acquireVsCodeApi()` at module load; the store under test is fed frames directly.
vi.mock('../bridge/vscodeBridge', () => ({ onHostMessage: () => () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A store fed by hand: `send` is the host posting a `modelStudio.role` frame. */
function storeWithSender(): { store: ModelStudioRoleStore; send(frame: Omit<ModelStudioRoleFrame, 'type'>): void } {
  let deliver: (frame: ModelStudioRoleFrame) => void = () => undefined;
  const store = createModelStudioRoleStore((type, listener) => {
    expect(type).toBe('modelStudio.role');
    deliver = listener;
    return () => undefined;
  });
  return { store, send: (frame) => deliver({ type: 'modelStudio.role', ...frame }) };
}

/** The ONE gate Evaluate and Register read, under a host whose role comes from the store (as `ModelStudioScreen` mounts it). */
function GateProbe({ store, sink }: { store: ModelStudioRoleStore; sink: Array<{ allowed: boolean; hint: string | undefined }> }) {
  const role = useModelStudioRole(store);
  const host = { t: (key: string) => key, errorText: () => '', role } as unknown as ModelStudioHost;
  return <ModelStudioHostProvider host={host}><GateReader sink={sink} /></ModelStudioHostProvider>;
}

function GateReader({ sink }: { sink: Array<{ allowed: boolean; hint: string | undefined }> }) {
  sink.push(useStudioRoleGate('developer'));
  return null;
}

describe('the Model Studio role frame', () => {
  it('regression: the role message updates the Evaluate/Register gate (unknown until it arrives, then the role decides)', () => {
    const { store, send } = storeWithSender();
    const sink: Array<{ allowed: boolean; hint: string | undefined }> = [];
    const root = createRoot(document.createElement('div'));
    act(() => { root.render(<GateProbe store={store} sink={sink} />); });
    // Before the host says: unknown ⇒ enabled.
    expect(sink.at(-1)).toEqual({ allowed: true, hint: undefined });

    act(() => { send({ tenantRole: 'viewer' }); });
    expect(sink.at(-1)).toEqual({ allowed: false, hint: 'common.requiresDeveloperRole' });

    // A workspace switch re-sends it.
    act(() => { send({ tenantRole: 'developer' }); });
    expect(sink.at(-1)).toEqual({ allowed: true, hint: undefined });
    act(() => { root.unmount(); });
  });

  it('regression: a frame without a role, or with a name this build does not know, reads as unknown (enabled)', () => {
    const { store, send } = storeWithSender();
    send({ tenantRole: 'viewer' });
    expect(store.get()).toBe('viewer');
    send({});
    expect(store.get()).toBeUndefined();
    send({ tenantRole: 'emperor' });
    expect(store.get()).toBeUndefined();
  });

  it('keeps a frame that arrived before anything subscribed', () => {
    const { store, send } = storeWithSender();
    send({ tenantRole: 'viewer' });
    const sink: Array<{ allowed: boolean; hint: string | undefined }> = [];
    const root = createRoot(document.createElement('div'));
    act(() => { root.render(<GateProbe store={store} sink={sink} />); });
    expect(sink.at(-1)).toEqual({ allowed: false, hint: 'common.requiresDeveloperRole' });
    act(() => { root.unmount(); });
  });
});
