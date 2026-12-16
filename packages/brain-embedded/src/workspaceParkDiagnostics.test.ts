import { describe, expect, it } from 'vitest';
import { formatChatDiagnostics, type ChatDiagnosticsData } from './chatDiagnostics';
import { gatherChatDiagnostics } from './gatherChatDiagnostics';
import { buildChatDiagnosticsReport, formatChatDiagnosticsReportJson } from './chatDiagnosticsReport';
import { decideLikelyCause, type VerdictSignals } from './brainVerdict';
import { workspaceParkLine, workspaceParkSignal, type ChatDiagnosticsWorkspacePark } from './workspaceParkDiagnostics';
import type { BrainTraceEvent } from './brainTriage';

const SINCE = Date.parse('2026-12-08T10:00:00.000Z');
const PARK: ChatDiagnosticsWorkspacePark = { tenantId: 1, keyTenantId: 14, reason: 'unreachable', status: 503, since: SINCE };

const chat = (over: Partial<ChatDiagnosticsData> = {}): ChatDiagnosticsData => ({
  surface: 'VS Code (VSIX)', chatId: 12, projectId: 3, tenantId: null, userId: null, ...over,
});
const render = (d: ChatDiagnosticsData) => formatChatDiagnostics(d).join('\n');

describe('workspaceParkLine / workspaceParkSignal', () => {
  it('words the line with the reason, the status and the tenant the key acts as', () => {
    expect(workspaceParkLine(PARK)).toBe(
      '- Workspace tenant (selected): #1 — PARKED since 2026-12-08T10:00:00.000Z: unreachable (HTTP 503); key acts as #14, so requests for #1 are not sent',
    );
  });
  it('omits the HTTP part when no status was received', () => {
    expect(workspaceParkLine({ ...PARK, status: undefined })).not.toContain('HTTP');
  });
  it('editor_key_required: the remedy is to sign in again or switch to the key workspace', () => {
    const signal = workspaceParkSignal({ ...PARK, reason: 'editor_key_required', status: 403 });
    expect(signal).toContain('REMEDY: sign in again to work in #1, or switch to workspace #14');
  });
  it('regression: sign_in_required says it will not recover by itself and the remedy is to sign in again', () => {
    const signal = workspaceParkSignal({ ...PARK, reason: 'sign_in_required', status: 401 });
    expect(signal).toContain('REMEDY: sign in again');
    expect(signal).toContain('will NOT recover by itself');
    expect(signal).not.toContain('retries automatically');
  });
  it('unreachable / invalid_response: the remedy is to switch to the key workspace', () => {
    expect(workspaceParkSignal(PARK)).toContain('REMEDY: switch to workspace #14');
    expect(workspaceParkSignal({ ...PARK, reason: 'invalid_response' })).toContain('not a workspace token');
  });
});

describe('the copied report for a parked workspace', () => {
  it('prints PARKED in place of MISMATCH and adds a Signals entry', () => {
    const out = render(chat({ tenantId: 14, workspaceTenantId: 1, workspacePark: PARK }));
    expect(out).toContain('- Workspace tenant (selected): #1 — PARKED since 2026-12-08T10:00:00.000Z: unreachable (HTTP 503)');
    expect(out).not.toContain('MISMATCH');
    expect(out).toContain('### Signals');
    expect(out).toContain('Workspace #1 is PARKED');
  });

  it('regression: with no park the mismatch and agreement lines are unchanged', () => {
    expect(render(chat({ tenantId: 14, workspaceTenantId: 1 }))).toContain('- Workspace tenant (selected): #1 — MISMATCH: platform writes will 403 against this workspace');
    expect(render(chat({ tenantId: 1, workspaceTenantId: 1 }))).toContain('- Workspace tenant (selected): #1 (same as the token tenant)');
    expect(render(chat({ tenantId: 14, workspaceTenantId: 1 }))).not.toContain('PARKED');
  });

  it('gather carries the park through, and only when present', async () => {
    const parked = await gatherChatDiagnostics({ surface: 'test', workspaceTenantId: 1, workspacePark: PARK });
    expect(parked.workspacePark).toEqual(PARK);
    const plain = await gatherChatDiagnostics({ surface: 'test', workspaceTenantId: 1 });
    expect('workspacePark' in plain).toBe(false);
  });

  it('the JSON block carries workspacePark', () => {
    const report = buildChatDiagnosticsReport({ diagnostics: chat({ workspacePark: PARK }), events: [], messages: [], surface: 'VS Code (VSIX)' });
    const json = formatChatDiagnosticsReportJson(report).join('\n');
    expect(json).toContain('"workspacePark":{"tenantId":1,"keyTenantId":14,"reason":"unreachable","status":503');
  });
});

describe('likelyCause names the parked workspace', () => {
  const idle: VerdictSignals = {
    running: false, memoryOnlyRun: false, providerFailure: false, noToolsAdvertised: false, narratedUnadvertised: false,
    announcedUnmadeToolCall: false, answeredInProse: false, noProgress: false, contextSignal: false, degradationSignal: false,
    unresolvedAppFailures: 0, workFiledNotStaffed: false, healthy: true,
  };
  it('the rule outranks everything but a run in flight', () => {
    expect(decideLikelyCause({ ...idle, workspaceParked: true })).toBe('workspace-parked');
    expect(decideLikelyCause({ ...idle, workspaceParked: true, providerFailure: true })).toBe('workspace-parked');
    expect(decideLikelyCause({ ...idle, workspaceParked: true, running: true })).toBe('run-in-progress');
  });
  it('regression: without the signal the verdict is unchanged', () => {
    expect(decideLikelyCause(idle)).toBe('healthy');
    expect(decideLikelyCause({ ...idle, workspaceParked: false, providerFailure: true })).toBe('provider-failure');
  });

  const parkedErr = 'policy gates unavailable: BuilderForce couldn\'t switch to workspace #1';
  it('a refused run (no trace) with a parked workspace and an error is workspace-parked', () => {
    const report = buildChatDiagnosticsReport({ diagnostics: chat({ workspacePark: PARK }), events: [], messages: [], surface: 's', conversationError: parkedErr });
    expect(report.likelyCause).toBe('workspace-parked');
  });
  it('a park with no conversation error does not name a cause', () => {
    const report = buildChatDiagnosticsReport({ diagnostics: chat({ workspacePark: PARK }), events: [], messages: [], surface: 's' });
    expect(report.likelyCause).toBeNull();
  });
  it('regression: an error without a park does not name one', () => {
    const report = buildChatDiagnosticsReport({ diagnostics: chat(), events: [], messages: [], surface: 's', conversationError: parkedErr });
    expect(report.likelyCause).toBeNull();
  });
  it('with a trace the same rule decides, via the run verdict', () => {
    const events: BrainTraceEvent[] = [{ ts: '2026-12-08T10:00:00.000Z', category: 'llm', label: 'llm.complete', args: { model: 'm' }, usage: { prompt: 10, completion: 5 }, textChars: 3 }];
    const report = buildChatDiagnosticsReport({ diagnostics: chat({ workspacePark: PARK }), events, messages: [], surface: 's', conversationError: parkedErr });
    expect(report.likelyCause).toBe('workspace-parked');
    expect(report.run?.likelyCause).toBe('workspace-parked');
  });
});
