import { describe, expect, it } from 'vitest';
import { KIND_MANIFEST_RUNTIME, kindOfRuntime } from './serviceRuntime';

describe('the blueprint ↔ manifest runtime vocabulary', () => {
  it.each(['mobile-expo', 'mobile-capacitor'] as const)('round-trips %s through its own runtime', (kind) => {
    const { runtime, role } = KIND_MANIFEST_RUNTIME[kind];
    expect(kindOfRuntime(runtime, role)).toBe(kind);
  });
});
