// @vitest-environment jsdom
/**
 * regression: OWN-G012 — `navigate_to page=training` opened the retired `/training`, which only
 * redirects to the dashboard. Training lives in a project's workspace (its Train tab), so the page
 * now needs the project id and opens that workspace.
 */
import { describe, expect, it, vi } from 'vitest';
import { buildPlatformActions } from './platformActions';
import { canvasAppPath } from '@/lib/canvas/canvasHost';

function navigateTo() {
  const navigate = vi.fn();
  const action = buildPlatformActions({ navigate }).find((a) => a.name === 'navigate_to')!;
  return { navigate, run: (args: Record<string, unknown>) => action.run(args) };
}

describe('regression: navigate_to training', () => {
  it('opens the project workspace that holds the Train tab, never the retired /training', async () => {
    const { navigate, run } = navigateTo();
    await run({ page: 'training', id: 42 });
    expect(navigate).toHaveBeenCalledWith(canvasAppPath(42));
    expect(navigate).not.toHaveBeenCalledWith('/training');
  });

  it('asks for the project id instead of bouncing to the dashboard', async () => {
    const { navigate, run } = navigateTo();
    const result = await run({ page: 'training' });
    expect(result).toMatchObject({ error: expect.stringContaining('needs an id') });
    expect(navigate).not.toHaveBeenCalled();
  });
});
