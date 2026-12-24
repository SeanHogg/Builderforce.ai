import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const publishModelToHuggingFace = vi.fn(async () => ({ url: 'https://huggingface.co/me/m', repoId: 'me/m', files: [] }));
const client = { fetchPublishedModelExport: vi.fn() };

vi.mock('@builderforce/model-studio', () => ({ useStudioHost: () => ({ client }) }));
vi.mock('@/lib/huggingFacePublish', () => ({
  isHuggingFaceRepoId: () => true,
  publishModelToHuggingFace: (...args: unknown[]) => (publishModelToHuggingFace as (...a: unknown[]) => unknown)(...args),
}));
vi.mock('@/hooks/usePanelTask', () => ({
  usePanelTask: () => ({
    busy: false,
    error: null,
    fail: vi.fn(),
    run: async (fn: () => Promise<unknown>) => fn(),
  }),
}));

import { HuggingFacePublishForm } from './HuggingFacePublishForm';

describe('HuggingFacePublishForm', () => {
  it("regression: publishes through the Studio host's client, not a web-only singleton", async () => {
    render(<HuggingFacePublishForm slug="my-model" fp16={false} />);
    fireEvent.change(document.getElementById('hf-publish-repo')!, { target: { value: 'me/m' } });
    fireEvent.change(document.getElementById('hf-publish-token')!, { target: { value: 'hf_x' } });
    fireEvent.click(screen.getByRole('button', { name: /publish/i }));
    await vi.waitFor(() => expect(publishModelToHuggingFace).toHaveBeenCalled());
    expect(publishModelToHuggingFace.mock.calls[0]![0]).toBe(client);
  });
});
