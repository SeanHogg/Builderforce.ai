import { expect, it, vi } from 'vitest';
import type { BrainRunContext } from './brainRunContext';
import { closeOutPort } from './deterministicFinish';

it('regression: only a project with a tool executor binds ticket close-out before work begins', () => {
  const runTool = vi.fn();
  const bind = (req: Partial<BrainRunContext['req']>) => closeOutPort({ req } as BrainRunContext);
  expect(bind({ runTool })).toBeUndefined();
  expect(bind({ projectId: 1 })).toBeUndefined();
  expect(bind({ projectId: 1, runTool })).toBeTypeOf('function');
  expect(runTool).not.toHaveBeenCalled();
});
