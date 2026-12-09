import { describe, expect, it } from 'vitest';
import { composeCanvasReport } from './canvasReportCompose';

describe('composeCanvasReport', () => {
  // regression: the canvas report text is unchanged now that it renders through the one builder
  it('regression: renders chat diagnostics, triage and the canvas section separated by one blank line', () => {
    const chatLines = ['## Chat diagnostics', '- Surface: Canvas'];
    const triage = '## Triage\nverdict: ok';
    const canvasLines = ['=== Canvas surface — Board ===', 'sessionId: s1'];
    expect(composeCanvasReport({ chat: { id: 'chat-diagnostics', lines: chatLines }, triage, canvasLines }))
      .toBe([chatLines.join('\n'), triage, canvasLines.join('\n')].join('\n\n'));
  });
});
