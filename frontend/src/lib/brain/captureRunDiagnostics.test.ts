import { expect, it } from 'vitest';
import { captureRunDiagnostics } from './captureDiagnostics';

it('includes a parseable Canvas report and does not certify a failed run without child evidence', () => {
  const block = captureRunDiagnostics({
    runKey: 'canvas:diagnostics-test:brain',
    owner: 'Canvas Brain',
    diagnostics: { surface: 'Canvas', chatId: null, mode: 'work' },
    messages: [],
    trace: [{
      ts: '2026-12-22T23:19:20.775Z', category: 'llm', label: 'llm.complete',
      isError: true, result: 'Invalid JSON payload received',
    }],
    running: false,
  });
  expect(block).toContain('### `pipeline.acceptance`');
  expect(block).toContain('Surface: Canvas');
  const json = block.split('```json\n')[1]!.split('\n```')[0]!;
  expect(JSON.parse(json)).toMatchObject({
    surface: 'Canvas', running: false, acceptance: { accepted: false, children: [] },
  });
});
