import { describe, expect, it } from 'vitest';
import { canvasDiagnosticsSection, type CanvasDiagnosticsSectionInput } from './canvasDiagnosticsSection';

function input(overrides: Partial<CanvasDiagnosticsSectionInput> = {}): CanvasDiagnosticsSectionInput {
  return {
    sessionId: 'session-1', title: 'Campaign', persistence: 'server', role: 'owner', revision: 7,
    realtimeState: 'online', connectionCount: 2,
    objects: [
      { id: 'chat-1', data: { kind: 'chat', title: 'Brain' } },
      { id: 'workflow-1', data: { kind: 'workflow', title: 'Send SMS', status: 'Complete' } },
    ],
    selectedObjectIds: ['workflow-1'], hiddenObjectCount: 0, lockedObjectCount: 1, redactedObjectCount: 0,
    canonicalResourceCount: 1, memberCount: 3, pendingInvitationCount: 1,
    brain: { scope: 'canvas', thinking: false, proposedChangeCount: 2, actionCount: 3 },
    ...overrides,
  };
}

const text = (i: CanvasDiagnosticsSectionInput) => canvasDiagnosticsSection(i).join('\n');

describe('canvasDiagnosticsSection', () => {
  it('captures session state, objects and the Canvas Brain block', () => {
    const out = text(input());
    expect(out).toContain('=== Canvas surface — Campaign ===');
    expect(out).toContain('sessionId: session-1');
    expect(out).toContain('revision: 7');
    expect(out).toContain('objectKinds: chat:1, workflow:1');
    expect(out).toContain('proposedChangesAwaitingReview: 2');
    expect(out).toContain('runnable: no (definition not linked)');
    expect(out).toContain('objectsVisibleToTurn: 2 of 2');
  });

  it('reports unsaved work rather than leaving it indistinguishable from saved', () => {
    const out = text(input({ unsavedChanges: true, saveInFlight: false, undoDepth: 4 }));
    expect(out).toContain('unsavedChanges: yes');
    expect(out).toContain('saveInFlight: no');
    expect(out).toContain('undoDepth: 4');
  });

  // regression: model completions, finish reasons and truncations come from the shared run trace via the shared
  // triage (`buildBrainTriageReport`); the canvas section no longer carries a canvas-owned (always empty) completions list.
  it('regression: carries no model completions block and derives no verdict', () => {
    const out = text(input());
    expect(out).not.toContain('Model completions');
    expect(out).not.toContain('disabledModels');
    expect(out).not.toContain('hit the model length limit');
    expect(out).not.toContain('Likely cause');
  });

  // regression: the section no longer carries its own transcript, trace or JSON appendix —
  // those come from the shared report.
  it('regression: carries no second transcript, trace or JSON appendix', () => {
    const out = text(input());
    expect(out).not.toContain('Session conversation');
    expect(out).not.toContain('Brain tool trace');
    expect(out).not.toContain('Brain session snapshot');
  });
});
