import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioError } from '@builderforce/model-studio';

/**
 * Promoting a canvas dataset to a corpus writes a WORKSPACE dataset (`POST /datasets/import`,
 * requireRole(DEVELOPER)), so editing the board is not enough. A Viewer is refused with a clear
 * tool error the Brain can relay — up front when the canvas knows the workspace role, and from
 * the server's refusal otherwise — never the server's raw text.
 */

const importCanvasDataset = vi.hoisted(() => vi.fn());
vi.mock('@/lib/modelStudio/webModelStudioClient', () => ({ importCanvasDataset }));
vi.mock('@/lib/auth', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/auth')>()), getStoredTenantToken: () => 'tenant-token' }));

import { CORPUS_ROLE_REQUIRED, canvasDataSourceActions } from './dataSources';
import type { CanvasActionContext } from './context';

const dataset = {
  id: 'ds-1',
  position: { x: 0, y: 0 },
  data: { kind: 'dataset', title: 'Tickets', columns: ['q', 'a'], rows: [{ q: 'How do I reset?', a: 'Use the link.' }] },
};

function promote(tenantRole?: string) {
  const ctx = {
    canEdit: true, sessionId: 's-1', tenantRole,
    stage: { nodes: () => [] }, t: (key: string) => key, openAccountGate: vi.fn(),
    nodes: () => [dataset],
  } as unknown as CanvasActionContext;
  const action = canvasDataSourceActions(ctx).find((a) => a.name === 'canvas_promote_dataset_to_corpus');
  if (!action) throw new Error('canvas_promote_dataset_to_corpus is not registered');
  return action.run({ datasetId: 'ds-1', instructionColumn: 'q', outputColumn: 'a', projectId: 4 });
}

// Braces matter: vitest runs a function returned from beforeEach as cleanup, and mockReset() returns the mock.
beforeEach(() => { importCanvasDataset.mockReset(); });

describe('canvas_promote_dataset_to_corpus — the workspace role', () => {
  it('regression: the server\'s role refusal comes back as the clear tool error, not the raw text', async () => {
    importCanvasDataset.mockRejectedValue(Object.assign(new StudioError('roleRequired'), {
      cause: Object.assign(new Error("Requires at least 'developer' role, caller has 'viewer'"), { status: 403 }),
    }));
    const result = await promote();
    expect(result).toEqual({ error: CORPUS_ROLE_REQUIRED });
    expect(CORPUS_ROLE_REQUIRED).toContain('requires the Developer role in this workspace');
    expect(JSON.stringify(result)).not.toContain('caller has');
  });

  it('regression: a viewer known to the canvas is refused BEFORE any request', async () => {
    const result = await promote('viewer');
    expect(result).toEqual({ error: CORPUS_ROLE_REQUIRED });
    expect(importCanvasDataset).not.toHaveBeenCalled();
  });

  it('regression: a developer promotes the corpus', async () => {
    importCanvasDataset.mockResolvedValue({ id: 'corpus-1', example_count: 1 });
    const result = await promote('developer');
    expect(result).toMatchObject({ ok: true, corpus: { id: 'corpus-1', exampleCount: 1, projectId: 4 } });
    expect(importCanvasDataset).toHaveBeenCalledTimes(1);
  });

  it('regression: another failure keeps its own message', async () => {
    importCanvasDataset.mockRejectedValue(new Error('Dataset use refused: training is not a permitted purpose'));
    const result = await promote('developer') as { error: string };
    expect(result.error).not.toBe(CORPUS_ROLE_REQUIRED);
  });
});
