import { expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { webviewInferenceMode } from './inferenceModeOption';

vi.mock('../bridge/vscodeBridge', () => ({ post: vi.fn() }));

const init = (over: object) => ({ inferenceMode: 'local-only', inferenceModeChosen: false, signedIn: false, localModels: [], ...over }) as unknown as InitData;
const local = [{ id: 'local/bfi/bonsai-1.7b-q1_0', label: 'Bonsai', runtime: 'bfi' }];

it('regression: with no account and a model on this computer, the first message is not held behind a question', () => {
  expect(webviewInferenceMode(init({ localModels: local }))?.needsChoice).toBe(false);
});

it('still asks someone who has a real choice to make', () => {
  expect(webviewInferenceMode(init({}))?.needsChoice).toBe(true);
  expect(webviewInferenceMode(init({ signedIn: true, localModels: local }))?.needsChoice).toBe(true);
});
