import { describe, expect, it } from 'vitest';
import { canvasImportSource, importedRows, MAX_IMPORTED_EXAMPLES, NO_USABLE_EXAMPLES } from './canvasImportSource';
import { fakeSourcePorts } from '../datasetFakes.testUtil';
import type { DatasetSourceInput } from './datasetSource';

const input = (options: Record<string, unknown>, name: string | null = 'Board rows'): DatasetSourceInput => ({
  tenantId: 7, projectId: 3, name, method: 'lora', options,
});

describe('canvas-import source (moved from POST /api/ide/datasets/import)', () => {
  it('regression: keeps rows with string instruction + output, defaults input to empty, drops the rest', () => {
    expect(importedRows([
      { instruction: 'q1', output: 'a1' },
      { instruction: 'q2', input: 'ctx', output: 'a2' },
      { instruction: 'no output' },
      { output: 'no instruction' },
      null,
    ])).toEqual([
      { instruction: 'q1', input: '', output: 'a1' },
      { instruction: 'q2', input: 'ctx', output: 'a2' },
    ]);
  });

  it('regression: caps one import at the same ceiling', () => {
    const rows = Array.from({ length: MAX_IMPORTED_EXAMPLES + 10 }, (_, i) => ({ instruction: `q${i}`, output: `a${i}` }));
    expect(importedRows(rows)).toHaveLength(MAX_IMPORTED_EXAMPLES);
  });

  it('regression: refuses an import with no usable row, with the same message', async () => {
    const out = await canvasImportSource.collect(input({ examples: [{ instruction: 'q' }] }), fakeSourcePorts().ports);
    expect(out).toEqual({ ok: false, code: 'empty', error: NO_USABLE_EXAMPLES });
  });

  it('regression: records what the corpus is when no capability prompt was given, plus its canvas origin', async () => {
    const out = await canvasImportSource.collect(
      input({ examples: [{ instruction: 'q', output: 'a' }], sourceSessionId: 'sess-1', sourceObjectId: 'obj-1' }),
      fakeSourcePorts().ports,
    );
    expect(out.ok && out.meta).toMatchObject({
      name: 'Board rows',
      capabilityPrompt: 'Imported from the canvas: Board rows',
      sourceSessionId: 'sess-1',
      sourceObjectId: 'obj-1',
    });
  });

  it('regression: governance documents go through the contract normalizers (malformed tags are dropped)', async () => {
    const out = await canvasImportSource.collect(
      input({ examples: [{ instruction: 'q', output: 'a' }], classifications: 'not-an-array', usePolicy: 42, capabilityPrompt: 'Support macros' }),
      fakeSourcePorts().ports,
    );
    expect(out.ok && out.meta.classifications).toEqual([]);
    expect(out.ok && out.meta.usePolicy).toBeNull();
    expect(out.ok && out.meta.capabilityPrompt).toBe('Support macros');
  });
});
