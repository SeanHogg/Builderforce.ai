import { describe, expect, it, vi } from 'vitest';

const LINES = ['## Chat diagnostics report', '```json', '{"v":1}', '```'];
const ACCEPTANCE = ['### `pipeline.acceptance`'];
const build = vi.fn((_input: unknown) => ({ v: 1 }));

vi.mock('@seanhogg/builderforce-brain-embedded', () => ({
  buildChatDiagnosticsReport: (input: unknown) => build(input),
  formatChatDiagnosticsReportJson: () => LINES,
  chatReportAcceptanceSection: () => ({ id: 'acceptance', lines: ACCEPTANCE }),
}));
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn() }));

import { captureDiagnosticsBlock } from './captureDiagnostics';

describe('captureDiagnosticsBlock', () => {
  // regression: the captured block is still the report lines joined by newlines, now rendered by the one builder
  it('regression: returns the report lines joined by newlines, with no added framing', () => {
    const block = captureDiagnosticsBlock({ diagnostics: {} as never, events: [], messages: [] });
    expect(block).toBe([...ACCEPTANCE, ...LINES].join('\n'));
  });

  it('passes the panel\'s sub-agents through to the report, so the acceptance check can read them', () => {
    const subagents = [{ handle: 'a1', name: 'Ada', label: 'scan', owner: 'root', depth: 1, running: false, events: [] }];
    captureDiagnosticsBlock({ diagnostics: {} as never, events: [], messages: [], subagents });
    expect(build).toHaveBeenLastCalledWith(expect.objectContaining({ subagents, surface: 'Web' }));
  });
});
