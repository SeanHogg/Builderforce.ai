import { describe, expect, it } from 'vitest';
import { canvasDeliverableLines, canvasObjectKindSummary, canvasObjectLines } from './creationCanvasDiagnostics';

describe('canvas object / deliverable summaries', () => {
  // A workflow card can say "Complete" while having no steps and no linked definition;
  // the summary must contradict the card rather than agree with it.
  it('reports a workflow that cannot run, however its status chip reads', () => {
    const rows = canvasObjectLines([{ id: 'workflow-1', data: { kind: 'workflow', title: 'Send SMS', status: 'Complete' } }]).join('\n');

    expect(rows).toContain('workflow-1 · workflow · "Send SMS" · status=Complete');
    expect(rows).toContain('authoredSteps: 0');
    expect(rows).toContain('runnable: no (definition not linked)');
  });

  it('names the call each authored step makes, and reports a linked definition as runnable', () => {
    const rows = canvasObjectLines([{
      id: 'workflow-1',
      data: {
        kind: 'workflow', title: 'Send SMS', status: 'Built',
        resourceId: 'workflow:def-9', workflowExecutable: true,
        steps: [{ title: 'Text the customer', connector: 'twilio', action: 'send_sms' }, { title: 'Follow up' }],
      },
    }]).join('\n');

    expect(rows).toContain('runnable: yes (definition def-9)');
    expect(rows).toContain('1. Text the customer → twilio.send_sms');
    expect(rows).toContain('2. Follow up → (no action)');
  });

  it('attributes every delivered output to the provider that produced it', () => {
    const rows = canvasDeliverableLines([{
      id: 'workflow-1',
      data: {
        kind: 'workflow',
        deliverables: [{ artifactKind: 'workflow-run', status: 'delivered', provider: 'browser-draft', createdAt: '2026-08-02T11:55:00.000Z', validation: { status: 'passed' } }],
      },
    }]).join('\n');

    expect(rows).toContain('workflow-run · delivered');
    expect(rows).toContain('provider=browser-draft');
    expect(rows).toContain('validation=passed');
  });

  it('counts object kinds sorted by kind', () => {
    expect(canvasObjectKindSummary([
      { id: 'a', data: { kind: 'workflow' } }, { id: 'b', data: { kind: 'chat' } }, { id: 'c', data: {} },
    ])).toBe('chat:1, unknown:1, workflow:1');
  });

  it('survives a payload that cannot be summarized', () => {
    expect(() => canvasObjectLines([{ id: 'x', data: { kind: 'workflow', title: 'X', steps: [null, 'bare string step', 42] } }])).not.toThrow();
  });
});
