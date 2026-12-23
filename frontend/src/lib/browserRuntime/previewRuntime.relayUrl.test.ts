import { describe, expect, it, vi } from 'vitest';

// The relay URL is read once, at module load: set an unsupported (nested) form before importing.
vi.stubEnv('NEXT_PUBLIC_PREVIEW_RELAY_URL', 'https://app1.preview.builderforce.ai/__bfwc/relay.html');

const { startPreviewRuntime } = vi.hoisted(() => ({ startPreviewRuntime: vi.fn() }));
vi.mock('@seanhogg/builderforce-webcontainers', () => ({
  previewOriginTemplate: (template: string) => template,
  startPreviewRuntime,
}));

const runtime = await import('./previewRuntime');

describe('the child preview boot', () => {
  it('regression: refuses an unsupported relay form by name instead of booting against it', async () => {
    await expect(runtime.bootChildPreviewRuntime('project-1', 'apps/web')).rejects.toThrow(/not a supported form/);
    expect(startPreviewRuntime).not.toHaveBeenCalled();
  });
});
