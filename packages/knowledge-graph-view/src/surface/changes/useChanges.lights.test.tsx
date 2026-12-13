// @vitest-environment jsdom
/** How `useChanges` says whether edited shapes are lit: a comparison, a camera that cannot paint, and a stage that fell back each have their own state. */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ChangesInput } from './useChanges';
import { useChanges } from './useChanges';
import type { WorkingChangesPort } from './types';

const port: WorkingChangesPort = {
    current: () => ({ files: [{ path: 'a.ts', status: 'modified' }], running: false, writes: 1, origin: 'workingTree' }),
    subscribe: () => () => undefined,
};

// A rest tuple, not a default parameter: an explicit `undefined` ("no port") must stay undefined instead of becoming `port`.
const lights = (over: { stageCamera: boolean; stageFallen: boolean; comparing?: boolean }, ...rest: [withPort?: WorkingChangesPort | undefined]) => {
    const withPort = rest.length > 0 ? rest[0] : port;
    const kg = { rootId: 'r', scopes: [], review: { available: false, start: vi.fn(), state: { status: 'idle' } } };
    const input = { kg, panel: null, setPanel: vi.fn(), comparing: false, targets: [], ...over } as unknown as ChangesInput;
    return renderHook(() => useChanges(withPort, input)).result.current.panel?.lights;
};

describe('useChanges lights', () => {
    it('regression: a stage camera that is drawing is lit', () => {
        expect(lights({ stageCamera: true, stageFallen: false })).toBe('lit');
    });

    it('regression: a stage camera that fell back to the List is stageFailed', () => {
        expect(lights({ stageCamera: true, stageFallen: true })).toBe('stageFailed');
    });

    it('regression: a camera that cannot paint is needStage, whether or not the stage fell back', () => {
        expect(lights({ stageCamera: false, stageFallen: false })).toBe('needStage');
        expect(lights({ stageCamera: false, stageFallen: true })).toBe('needStage');
    });

    it('an open comparison wins over everything', () => {
        expect(lights({ stageCamera: true, stageFallen: true, comparing: true })).toBe('comparing');
    });

    it('has no sheet data without a port', () => {
        expect(lights({ stageCamera: true, stageFallen: false }, undefined)).toBeUndefined();
    });
});
