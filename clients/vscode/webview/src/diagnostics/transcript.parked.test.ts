import { describe, it, expect } from 'vitest';
import { buildTranscript } from './transcript';
import type { BrainMessage, ChatDiagnosticsData } from '@seanhogg/builderforce-brain-embedded';

const PARK = { tenantId: 1, keyTenantId: 14, reason: 'unreachable' as const, status: 503, since: Date.parse('2026-12-08T10:00:00.000Z') };
const CHAT: ChatDiagnosticsData = { surface: 'VS Code (VSIX)', chatId: 9, projectId: 7 };
const MESSAGES = [{ role: 'user', content: 'hello' } as BrainMessage];
const ERROR = "policy gates unavailable: BuilderForce couldn't switch to workspace #1";

const transcript = (diagnostics: ChatDiagnosticsData, error: string) =>
  buildTranscript({ messages: MESSAGES, trace: [], assistantName: 'BuilderForce', error, diagnostics });

describe('the human report for a run refused by a parked workspace', () => {
  it('regression: no trace events + a park + an error yields the workspace-parked Likely cause line', () => {
    const out = transcript({ ...CHAT, workspacePark: PARK }, ERROR);
    expect(out).toContain('Likely cause: WORKSPACE PARKED');
    expect(out).toContain('PARKED since 2026-12-08T10:00:00.000Z');
  });

  it('regression: without a park, a refused run with no trace still draws no diagnostics verdict', () => {
    expect(transcript(CHAT, ERROR)).not.toContain('Likely cause:');
  });

  it('regression: a park with no error draws no verdict either', () => {
    expect(transcript({ ...CHAT, workspacePark: PARK }, '')).not.toContain('Likely cause:');
  });
});
