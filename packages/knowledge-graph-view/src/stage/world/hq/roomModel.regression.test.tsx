// @vitest-environment jsdom
/** The caption on the box of a model that cannot be shown: the reason the Room design tab gives, from the same words. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoomFurnitureModelArgs, UploadedModelWords } from '@builderforce/stage3d';
import { ROOM_DESIGNER_LABELS_EN } from '../../../roomDesigner/roomDesignerLabels';
import { refusalText } from '../../../roomDesigner/roomWords';
import { roomModelRenderer } from './RoomModel';

const read = vi.hoisted(() => ({ now: null as unknown }));
vi.mock('@builderforce/stage3d', () => ({
    useUploadedModel: () => read.now,
    uploadedModelRenderer: (_readFile: unknown, words: UploadedModelWords) => () => <p data-testid="caption">{words.failed}</p>,
}));

const words = { loading: 'Loading the model…', failed: 'This model could not be shown' };
const args = { model: { url: 'https://files.example/a.glb', format: 'glb' }, paint: { color: '#808080', roughness: 1, metalness: 0 }, fallback: null, scale: [1, 1, 1], height: 1 } as RoomFurnitureModelArgs;
const problem = (error: unknown) => refusalText(error, ROOM_DESIGNER_LABELS_EN);
const caption = (now: unknown, why?: typeof problem) => {
    read.now = now;
    render(<>{roomModelRenderer(async () => new ArrayBuffer(0), words, why)(args)}</>);
    return screen.getByTestId('caption').textContent;
};

afterEach(cleanup);

describe('regression: a model the World cannot show says why', () => {
    const refusal = { code: 'too-many-nodes', detail: { actual: 5001, limit: 5000 } };

    it('regression: in the very words of the Room design tab', () => {
        const reason = problem(refusal);
        expect(reason).toBeTruthy();
        expect(caption({ model: null, error: refusal }, problem)).toBe(reason);
    });

    it('in the general words for an error that is no refusal, and while the file is still loading', () => {
        expect(caption({ model: null, error: new Error('HTTP 404') }, problem)).toBe(words.failed);
        cleanup();
        expect(caption(null, problem)).toBe(words.failed);
    });

    it('in the general words for a host that gives no reason', () => {
        expect(caption({ model: null, error: refusal })).toBe(words.failed);
    });
});
