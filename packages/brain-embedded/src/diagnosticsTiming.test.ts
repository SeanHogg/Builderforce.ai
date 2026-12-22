import { expect, it } from 'vitest';
import { buildChatDiagnosticsReport, formatChatDiagnosticsReportJson } from './chatDiagnosticsReport';
import type { ChatDiagnosticsData } from './chatDiagnostics';
import type { BrainTraceEvent } from './brainTriage';
import { formatWorkflowDiagnostics } from './workflowDiagnostics';

it('regression: Web and VSIX copy the same measured review attempts and distinguish zero from missing time', () => {
  const events: BrainTraceEvent[] = [0, 4, 11, null].map((duration, index) => ({
    ts: new Date(100 * index).toISOString(), category: 'message', label: 'workflow.stage',
    args: { schemaVersion: 1, id: String(index), runId: 'owner', stage: 'finish', operation: 'code_health',
      entryPoint: 'web', step: index, startedAt: 100 * index,
      ...(duration === null ? { status: 'running' } : { status: 'completed', endedAt: 100 * index + duration, durationMs: duration }) },
  }));
  const workflows = ['Web', 'VS Code (VSIX)'].map(surface => {
    const report = buildChatDiagnosticsReport({ diagnostics: {} as ChatDiagnosticsData, surface, events: [...events, ...events], messages: [] });
    const workflow = report.run!.workflow;
    expect(workflow.stages.find(s => s.stage === 'finish')?.operations?.[0]).toMatchObject({
      operation: 'code_health', attempts: 4, timedAttempts: 3, totalMs: 15, p50Ms: 4, p95Ms: 11, running: 1,
    });
    expect(formatWorkflowDiagnostics(workflow).join('\n')).toContain('| finish.code_health | incomplete |');
    expect(formatChatDiagnosticsReportJson(report).join('\n')).toContain('"p95Ms"');
    return workflow;
  });
  expect(workflows[0]).toEqual(workflows[1]);
});
