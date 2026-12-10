import { describe, expect, it, vi } from 'vitest';

const LINES = ['## Chat diagnostics report', '```json', '{"v":1}', '```'];

vi.mock('@seanhogg/builderforce-brain-embedded', () => ({
  buildChatDiagnosticsReport: () => ({ v: 1 }),
  formatChatDiagnosticsReportJson: () => LINES,
}));
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn() }));

import { captureDiagnosticsBlock } from './captureDiagnostics';

describe('captureDiagnosticsBlock', () => {
  // regression: the captured block is still the report lines joined by newlines, now rendered by the one builder
  it('regression: returns the report lines joined by newlines, with no added framing', () => {
    const block = captureDiagnosticsBlock({ diagnostics: {} as never, events: [], messages: [] });
    expect(block).toBe(LINES.join('\n'));
  });
});
