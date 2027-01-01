// @vitest-environment jsdom
import { useMemo } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { assessmentGate } from '@/lib/academic/assessment';
import { registerCanvasComposer } from '@/lib/brain/canvasComposerSeed';
import { useDockedBrain } from '@/lib/brain/dockedBrain';
import { CanvasProviders } from './CanvasProviders';
import { useCanvasTurnQueue } from './hooks/useCanvasTurnQueue';
import { CanvasTestProviders } from './testing/CanvasTestProviders';

// The shared turn door and run store are the brain-embedded package's; only the hold step is faked here.
// The rest of the package stays real: the turn queue's import chain reaches `builderforceApi`, which calls
// `createBrainRestPersistence` at module load.
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  clearRunError: vi.fn(),
  startsRun: () => true,
  useChatTurns: () => ({ queued: { submit: () => false }, stop: vi.fn() }),
}));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

afterEach(cleanup);

function DockedButtons() {
  const docked = useDockedBrain();
  return (
    <>
      <button onClick={() => docked?.ask('fix it')}>ask</button>
      <button onClick={() => docked?.seedComposer('use this image')}>seed</button>
    </>
  );
}

type CanvasProps = { closedBook: boolean; evaluate: (text?: string) => void; reveal: () => void };

// The turn queue reads the session, the run, the prompt and the pill from the canvas providers, so it is mounted under them.
function Canvas(props: CanvasProps) {
  const runtime = useMemo(() => ({
    appendTimeline: vi.fn(() => 'id'),
    assistantGate: assessmentGate(props.closedBook ? 'closed' : 'open'),
    resolvedScopeMode: 'canvas' as const,
    scopedNodeIds: new Set<string>(),
  }), [props.closedBook]);
  return <CanvasTestProviders sessionId="s1" persistence="local" runtime={runtime as never}><CanvasUnderTest {...props} /></CanvasTestProviders>;
}

function CanvasUnderTest({ evaluate, reveal }: CanvasProps) {
  const { startCanvasTurn } = useCanvasTurnQueue({
    evaluateCanvas: evaluate,
    exportArtifact: vi.fn(async () => ''),
  });
  return (
    <CanvasProviders
      surface="room" runner={vi.fn() as never} boardBridge={{} as never} spacePresence={{} as never}
      diagnostics={{ buildDiagnostics: () => '', copyDiagnostics: async () => undefined }} openBrainDock={reveal} startCanvasTurn={startCanvasTurn}
    >
      <DockedButtons />
    </CanvasProviders>
  );
}

describe('CanvasProviders — the docked Brain', () => {
  it('regression: "Fix with the Brain" goes through the turn door, so a closed-book canvas starts no turn', () => {
    const evaluate = vi.fn();
    render(<Canvas closedBook evaluate={evaluate} reveal={vi.fn()} />);
    fireEvent.click(screen.getByText('ask'));
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('regression: the same ask starts the turn when the assistant is allowed', () => {
    const evaluate = vi.fn();
    const reveal = vi.fn();
    render(<Canvas closedBook={false} evaluate={evaluate} reveal={reveal} />);
    fireEvent.click(screen.getByText('ask'));
    expect(evaluate).toHaveBeenCalledWith('fix it');
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it('regression: seedComposer puts the text in the canvas prompt (no docked composer is registered) and reveals', () => {
    const receiver = vi.fn();
    const off = registerCanvasComposer(receiver);
    const reveal = vi.fn();
    render(<Canvas closedBook={false} evaluate={vi.fn()} reveal={reveal} />);
    fireEvent.click(screen.getByText('seed'));
    expect(receiver).toHaveBeenCalledWith('use this image');
    expect(reveal).toHaveBeenCalledTimes(1);
    off();
  });
});
