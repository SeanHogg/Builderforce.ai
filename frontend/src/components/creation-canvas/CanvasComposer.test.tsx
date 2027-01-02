import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

// Real English copy: a segment labelled "creationCanvas.composerIntent.captureIdea.label"
// tells nobody what pressing Enter will do, and what it does is the whole point of the
// control. One shared resolver, so this file cannot drift from the shipped catalog.
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
// `ChatInput` reaches for the router to open the ideation page from its own `/` menu.
// Rendered outside an app router there is none, exactly as `ChatInput.running.test` says.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import type { CanvasPromptPlacement } from '@/lib/canvasPromptPlacement';
import { canvasSurfaceDefinition, type CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasComposer } from './CanvasComposer';
import type { CanvasSessionFacts } from './chrome/canvasSessionContext';
import type { CanvasModelSubmitRef } from './hooks/useCanvasComposerCommands';
import type { SurfaceComposerCommands } from '@/lib/brain/composerCommands/useSurfaceComposerCommands';
import { CanvasTestValues } from './testing/CanvasTestValues';

const session: Partial<CanvasSessionFacts> = { sessionId: 'composer-test', boardPath: '/create/composer-test', notify: vi.fn() };

/** What the composer reads from the canvas's contexts (AE-G089) and what a test therefore fixes through them rather than as props. */
interface ContextFields {
  surface: CanvasSurfaceId;
  editable: boolean;
  promptPlacement: CanvasPromptPlacement;
  setPromptPlacement: (placement: CanvasPromptPlacement) => void;
  updateBrainDock: (patch: Record<string, unknown>) => void;
  actions: { open: boolean; onToggle: () => void };
  composerCommands: { surface: SurfaceComposerCommands; modelSubmitRef: CanvasModelSubmitRef };
  conversationStarted: boolean;
}

type Props = React.ComponentProps<typeof CanvasComposer> & ContextFields;

/**
 * ONE COMPOSER, ONE MEANING PER SURFACE.
 *
 * The defect these guard is a screen with two text fields on it: the canvas's own
 * composer at the bottom and, on the Ideas surface, a capture form of the surface's own
 * eight hundred pixels above it — both asking for a sentence, neither saying which one
 * the Enter key belonged to. A surface contributes a VERB now, and the composer routes
 * the submit. So the properties worth pinning are: the choice is only drawn when there
 * IS one, Enter goes where the armed verb says, a viewer who cannot edit is never
 * offered a verb that writes, and changing surface does not leave the last surface's
 * verb armed under the new one's placeholder. The Ideas surface offers two verbs; the
 * board (`graph`) offers Ask alone.
 */
function renderComposer(overrides: Partial<Props> = {}) {
  // The shared command surface, reduced to what a line that is NOT a command does: it falls through to the composer's own submit.
  const modelSubmitRef = { current: () => undefined as void };
  const surface = {
    submit: () => modelSubmitRef.current(), queueOr: (queueAfter: () => void) => queueAfter, run: vi.fn(), commands: undefined,
    renderMessage: () => undefined, failure: null, dismissFailure: vi.fn(), labels: {}, menuLabels: {},
  } as unknown as Props['composerCommands']['surface'];
  const props: Props = {
    composerCommands: { surface, modelSubmitRef },
    docked: false,
    surface: 'ideas',
    editable: true,
    preferAsk: false,
    onAsk: vi.fn(),
    onCaptureIdea: vi.fn(),
    promptPlacement: 'float',
    setPromptPlacement: vi.fn(),
    brainDockDrawn: false,
    updateBrainDock: vi.fn(),
    actions: { open: false, onToggle: vi.fn() },
    conversationStarted: false,
    input: { value: 'Dog walking for towers', onChange: vi.fn() },
    ...overrides,
  };
  const draw = (next: Props) => {
    // The fields the composer reads are published as the canvas publishes them: the board's state, the runtime and the intake actions.
    const { surface: surfaceId, editable, promptPlacement, setPromptPlacement, updateBrainDock, actions, composerCommands, conversationStarted, ...own } = next;
    return (
      <CanvasTestValues
        session={session}
        boardState={{
          surface: surfaceId, surfaceDef: canvasSurfaceDefinition(surfaceId), promptPlacement, setPromptPlacement, brainRunStartedAt: null,
          scopeMode: 'auto', setScopeMode: vi.fn(), setTwilioPromptSelected: vi.fn(), actionsOpen: actions.open, toggleActionsSheet: actions.onToggle,
        } as never}
        runtime={{
          cardsEditable: editable, evermindProjectId: null, scopeLabel: 'Whole canvas', effectiveSelectedIds: [], updateBrainDock, memoryLoading: false,
          canvasComposer: { conversationStarted, historyEntries: undefined, composerCommands },
        } as never}
        actions={{ intake: { applyTemplate: vi.fn() } } as never}
      >
        <CanvasComposer {...own} />
      </CanvasTestValues>
    );
  };
  const view = render(draw(props));
  return { ...props, rerender: (next: Partial<Props>) => view.rerender(draw({ ...props, ...next })) };
}

/** The box, by the name the ARMED verb gives it. */
const field = () => screen.getByRole('textbox');

describe('the one composer, read from context (AE-G089)', () => {
  it('draws the verb only when the surface offers more than one', () => {
    const { rerender } = renderComposer();
    // Two verbs: a real choice, so a real control — and it reports itself as one, which
    // `aria-pressed` on two buttons could not (that allows "both on" and "neither on",
    // and this control can be in neither state).
    const group = screen.getByTestId('canvas-composer-intent');
    expect(group).toHaveAttribute('role', 'radiogroup');
    expect(screen.getByTestId('canvas-composer-intent-captureIdea')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('canvas-composer-intent-ask')).toHaveAttribute('aria-checked', 'false');

    // One verb: nothing to choose, so nothing is drawn. A segmented control with one
    // segment is a label wearing a control's chrome — the placeholder already says what
    // the field is for.
    rerender({ surface: 'room' });
    expect(screen.queryByTestId('canvas-composer-intent')).toBeNull();
  });

  it('names the box and its button after the armed verb', () => {
    renderComposer();
    // The scratchpad's default: a plain line is a card.
    expect(field()).toHaveAttribute('placeholder', 'Jot an idea. Enter captures it as a card; Ask Brain sends it to Brain instead.');
    expect(screen.getByRole('button', { name: 'Capture' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('canvas-composer-intent-ask'));
    expect(field()).toHaveAttribute('placeholder', 'Ask Brain about this canvas');
    expect(screen.getByRole('button', { name: 'Send to Brain' })).toBeInTheDocument();
  });

  it('routes Enter to the armed verb, and only to it', () => {
    const { onAsk, onCaptureIdea } = renderComposer();

    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onCaptureIdea).toHaveBeenCalledWith('Dog walking for towers');
    expect(onAsk).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('canvas-composer-intent-ask'));
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onAsk).toHaveBeenCalledWith('Dog walking for towers');
    // The capture handler was not called a second time: one line, one meaning.
    expect(onCaptureIdea).toHaveBeenCalledTimes(1);
  });

  /** Send and Enter are ONE branch inside the composer — the two can never disagree
   *  about what a line meant, which is the whole reason the verb is drawn on screen. */
  it('routes the send button the same way it routes Enter', () => {
    const { onCaptureIdea } = renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'Capture' }));
    expect(onCaptureIdea).toHaveBeenCalledWith('Dog walking for towers');
  });

  it('regression: Enter goes through the `/` command surface first; a line that is a command never reaches the verb', () => {
    const modelSubmitRef = { current: () => undefined as void };
    const runCommand = vi.fn();
    // A NEUTRAL command surface: it owns the line (no routing is re-implemented here — the real classification is exercised
    // end to end in `useCanvasComposer.e2e.test.tsx`). This test pins only that Enter goes to the surface, never straight to a verb.
    const surface = {
      submit: vi.fn(() => { runCommand(); }),
      queueOr: (queueAfter: () => void) => queueAfter, run: vi.fn(), commands: undefined,
      renderMessage: () => undefined, failure: null, dismissFailure: vi.fn(), labels: {}, menuLabels: {},
    } as unknown as Props['composerCommands']['surface'];
    const { onCaptureIdea, onAsk } = renderComposer({
      composerCommands: { surface, modelSubmitRef },
      input: { value: '/starter-kit', onChange: vi.fn() },
    });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(surface.submit).toHaveBeenCalledTimes(1);
    expect(runCommand).toHaveBeenCalledTimes(1);
    expect(onCaptureIdea).not.toHaveBeenCalled();
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('regression: a line that is not a command falls through to the armed verb (the canvas turn is unchanged)', () => {
    const modelSubmitRef = { current: () => undefined as void };
    const surface = {
      submit: () => modelSubmitRef.current(), queueOr: (queueAfter: () => void) => queueAfter, run: vi.fn(), commands: undefined,
      renderMessage: () => undefined, failure: null, dismissFailure: vi.fn(), labels: {}, menuLabels: {},
    } as unknown as Props['composerCommands']['surface'];
    const { onCaptureIdea } = renderComposer({ composerCommands: { surface, modelSubmitRef } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onCaptureIdea).toHaveBeenCalledWith('Dog walking for towers');
  });

  it('regression: the published model submit sends the line it is GIVEN, not this render\'s (stale) box — the `//` escape sets the box and submits in one tick', () => {
    const modelSubmitRef = { current: (() => undefined) as (text?: string) => void };
    const surface = {
      submit: vi.fn(), run: vi.fn(), commands: undefined,
      renderMessage: () => undefined, failure: null, dismissFailure: vi.fn(), labels: {}, menuLabels: {},
    } as unknown as Props['composerCommands']['surface'];
    const { onCaptureIdea } = renderComposer({ composerCommands: { surface, modelSubmitRef }, input: { value: '//old line', onChange: vi.fn() } });
    modelSubmitRef.current('/literal slash message');
    expect(onCaptureIdea).toHaveBeenCalledWith('/literal slash message');
    expect(onCaptureIdea).not.toHaveBeenCalledWith('//old line');
  });

  it('regression: the canvas draws no Queue button (Send was the queue before commands; Alt+Enter queueing is not offered here)', () => {
    renderComposer({ input: { value: 'Dog walking for towers', onChange: vi.fn(), running: true } as never });
    expect(screen.queryByRole('button', { name: /queue/i })).toBeNull();
  });

  it('never submits an empty or blank line', () => {
    const { onAsk, onCaptureIdea } = renderComposer({ input: { value: '   ', onChange: vi.fn() } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onCaptureIdea).not.toHaveBeenCalled();
    expect(onAsk).not.toHaveBeenCalled();
  });

  /** A viewer who cannot change the board must not be offered a verb whose only outcome
   *  would be a silent no — the offer narrows rather than the button being drawn dead. */
  it('withdraws the writing verb from a viewer who cannot edit', () => {
    const { onCaptureIdea, onAsk } = renderComposer({ editable: false });
    expect(screen.queryByTestId('canvas-composer-intent')).toBeNull();
    expect(field()).toHaveAttribute('placeholder', 'Ask Brain about this canvas');
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onCaptureIdea).not.toHaveBeenCalled();
    expect(onAsk).toHaveBeenCalledWith('Dog walking for towers');
  });

  /**
   * THE RESET THAT MAKES SURFACES SAFE. Arming Ask on the scratchpad and then leaving it
   * must not carry that choice onto a surface that never offered a choice — and coming
   * back must land on the scratchpad's own default rather than on whatever was pressed
   * three surfaces ago.
   */
  it('resets to the surface default when the offer changes', () => {
    const { rerender } = renderComposer();
    fireEvent.click(screen.getByTestId('canvas-composer-intent-ask'));
    expect(screen.getByTestId('canvas-composer-intent-ask')).toHaveAttribute('aria-checked', 'true');

    rerender({ surface: 'room' });
    expect(screen.queryByTestId('canvas-composer-intent')).toBeNull();

    rerender({ surface: 'ideas' });
    expect(screen.getByTestId('canvas-composer-intent-captureIdea')).toHaveAttribute('aria-checked', 'true');
  });

  /**
   * THE PHONE BRAIN SHEET'S ASSERTION. Opening the conversation means you are talking to
   * it, so a line typed with the sheet open must not land silently on the board as a
   * card. It is a PREFERENCE and not a set: withdrawing it hands the surface's own
   * default back rather than leaving Ask armed for ever.
   */
  it('arms the preferred verb while the host asks for it, and restores the default after', () => {
    const { rerender } = renderComposer();
    rerender({ preferAsk: true });
    expect(screen.getByTestId('canvas-composer-intent-ask')).toHaveAttribute('aria-checked', 'true');

    rerender({ preferAsk: false });
    expect(screen.getByTestId('canvas-composer-intent-captureIdea')).toHaveAttribute('aria-checked', 'true');
  });

  it('regression: the composer takes the surface, editability and the actions sheet from context, so its props carry none of them', () => {
    const onToggle = vi.fn();
    renderComposer({ surface: 'room', editable: false, actions: { open: true, onToggle } });
    expect(screen.queryByTestId('canvas-composer-intent')).toBeNull();
    fireEvent.click(screen.getByTestId('canvas-actions-trigger'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  /**
   * The phone's whole command bar rides in front of the field. The sheet, its state and
   * its handlers all belong to the host — this only gives its trigger the slot.
   */
  it('gives the host actions sheet a trigger in front of the field', () => {
    const onToggle = vi.fn();
    renderComposer({ actions: { open: false, onToggle } });
    fireEvent.click(screen.getByTestId('canvas-actions-trigger'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  /** Floating, a running turn is narrated by THE shared live row in a pill above the box. */
  it('narrates a running turn with the shared live row while it floats', () => {
    renderComposer({ input: { value: '', onChange: vi.fn(), running: true } });
    expect(screen.getByTestId('canvas-run-activity')).toBeInTheDocument();
  });

  /** Docked into the Brain panel the composer is that panel's last row, so it draws
   *  neither its own header nor the run pill the panel's transcript already narrates. */
  it('drops its own chrome when it is docked into the Brain panel', () => {
    renderComposer({
      docked: true,
      promptPlacement: 'docked',
      input: { value: '', onChange: vi.fn(), running: true },
    });
    expect(screen.getByTestId('canvas-composer')).toHaveAttribute('data-placement', 'docked');
    expect(screen.queryByTestId('canvas-prompt-dock')).toBeNull();
    expect(screen.queryByTestId('canvas-prompt-close')).toBeNull();
    expect(screen.queryByTestId('canvas-run-activity')).toBeNull();
  });

  /** "An agent" on a board whose app has a manifest could mean a teammate or a feature of
   *  the app; choosing the feature sends the line to the declaration form, not to Brain. */
  it('captures a feature request verbatim even when the app can define agents', () => {
    const value = 'Add an agent that triages issues';
    const { onCaptureIdea } = renderComposer({
      appAgents: { hasAppManifest: true, onDefine: vi.fn() },
      input: { value, onChange: vi.fn() },
    });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onCaptureIdea).toHaveBeenCalledWith(value);
  });

  it('hands an agent request to the app declaration when the reader picks the feature', () => {
    const onDefine = vi.fn();
    const { onAsk } = renderComposer({
      surface: 'room',
      appAgents: { hasAppManifest: true, onDefine },
      input: { value: 'Add an agent that triages issues', onChange: vi.fn() },
    });
    fireEvent.click(screen.getByTestId('canvas-composer-clarifier-agentChoice-feature-in-app'));
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onDefine).toHaveBeenCalledWith('Add an agent that triages issues');
    expect(onAsk).not.toHaveBeenCalled();
  });

  /** Docking puts the prompt in the Brain panel, so it opens that panel too. */
  it('opens the Brain panel when the prompt is docked into it', () => {
    const { setPromptPlacement, updateBrainDock } = renderComposer();
    fireEvent.click(screen.getByTestId('canvas-prompt-dock'));
    expect(setPromptPlacement).toHaveBeenCalledWith('docked');
    expect(updateBrainDock).toHaveBeenCalledWith({ open: true });
  });

  it('regression: over the World it is the slim row, which is not dragged and whose Brain opens the conversation', () => {
    const { rerender, updateBrainDock } = renderComposer({ surface: 'room' });
    expect(screen.getByTestId('canvas-composer')).toHaveAttribute('data-slim', 'true');
    expect(screen.queryByTestId('canvas-panel-drag-handle')).toBeNull();
    fireEvent.click(screen.getByTestId('world-prompt-brain'));
    expect(updateBrainDock).toHaveBeenCalledWith({ open: true });
    // In the Brain panel it is that panel's own full box.
    rerender({ docked: true });
    expect(screen.getByTestId('canvas-composer')).not.toHaveAttribute('data-slim');
    expect(screen.queryByTestId('world-prompt-brain')).toBeNull();
  });

  /** PRD 51 D3: the Canvas Agents tab carries the SAME failover control the web chat does. */
  const modelListInput = (failover?: Props['input']['failover']): Props['input'] => ({
    value: 'x', onChange: vi.fn(),
    modelSelection: { mode: 'model', model: 'free/qwen' },
    modelOptions: { configured: [], byo: [], free: ['free/qwen'], plan: [], paid: [] },
    modelIdentity: { product: 'pro', canChoose: true },
    onModelSelectionChange: vi.fn(),
    ...(failover ? { failover } : {}),
  });
  // The failover control is a paid, signed-in account's: the composer is signed in only when the board persists to the server (account states).
  beforeEach(() => { session.persistence = 'server'; });
  afterEach(() => { delete session.persistence; });
  const openModelList = () => {
    fireEvent.click(document.querySelector('.bf-pmenu__trigger')!);
    fireEvent.click(document.getElementById('bf-pmenu-tab-agents')!);
    // The model list opens under BuilderForce's row.
    fireEvent.click(screen.getByRole('button', { name: /^Model/, expanded: false }));
  };

  it('regression: the Canvas composer mounts the failover control in its Agents tab', () => {
    renderComposer({ surface: 'room', input: modelListInput({ settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn() }) });
    openModelList();
    expect(screen.getByRole('switch')).toBeInTheDocument();
  });

  it('shows no failover control where the host passes none', () => {
    renderComposer({ surface: 'room', input: modelListInput() });
    openModelList();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
