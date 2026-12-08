/**
 * ONE stand-in for the Brain's model turn, for tests that mount `CreationCanvas`.
 *
 * The board used to carry its own keyword-matched fake turn behind
 * `process.env.NODE_ENV === 'test'` — production code that only tests ran, and that
 * produced notices and objects no real turn ever does. Tests now replace the model
 * call itself and leave every other step of the turn REAL: the runner below is what
 * `runCreationCanvasAi` resolves to, and anything it puts on the board goes through
 * the board's own `canvas_add_object` tool, the proposal stage, auto-apply and the
 * notices a user actually sees.
 *
 * Since PRD 51 the reply row and the board's tail are NOT the caller's: `runCreationCanvasAi` hands them to the shared run,
 * which saves the reply through the turn's `runPersistence` port and then calls its `afterSettle` (stage or apply what the
 * turn proposed). An answered turn here does the same two steps, in that order, so the transcript and the board see exactly
 * what a real finished run leaves.
 *
 * Install it per file (vi.mock is hoisted, so the factory imports this lazily):
 *
 *   vi.mock('@/lib/creationCanvasAi', async (importOriginal) =>
 *     (await import('@/test/canvasTurnRunnerMock')).canvasTurnRunnerModule(
 *       await importOriginal<typeof import('@/lib/creationCanvasAi')>()));
 */
import { vi } from 'vitest';
import type * as CreationCanvasAi from '@/lib/creationCanvasAi';
import { writeStoredInferenceMode } from '@/lib/localFirst/webInferenceMode';
import { newCanvasTurnState, type CanvasTurnState } from '@/lib/canvasTurnState';

export type CanvasTurnOptions = Parameters<typeof CreationCanvasAi.runCreationCanvasAi>[0];

/** What `runCreationCanvasAi` is while the mock is installed. */
export const canvasTurnRunner = vi.fn<(options: CanvasTurnOptions) => Promise<string>>(() => new Promise<string>(() => undefined));

/** The real module with only the model call replaced. */
export function canvasTurnRunnerModule(actual: typeof CreationCanvasAi): typeof CreationCanvasAi {
  return { ...actual, runCreationCanvasAi: canvasTurnRunner };
}

/**
 * The person already chose where models run — Local only, the anonymous default, so
 * nothing else about the board changes — and the first-run gate lets every canvas turn
 * straight through. Call after clearing storage; a test of the first-run question itself
 * leaves the choice unmade instead.
 */
export function chooseWhereModelsRun(mode: 'local-only' | 'hybrid' | 'specific' = 'local-only'): void {
  writeStoredInferenceMode(mode);
}

/** Every turn stays in flight and nothing leaves the test — the default. */
export function holdCanvasTurns(): void {
  canvasTurnRunner.mockReset();
  canvasTurnRunner.mockImplementation(() => new Promise<string>(() => undefined));
}

/**
 * Put one object on the board the way a model's tool call would: through the turn's
 * own `canvas_add_object` action. A refusal fails loudly — a fixture the tool would
 * reject is a fixture no real turn could produce.
 */
export async function stageCanvasObject(options: CanvasTurnOptions, args: Record<string, unknown>): Promise<void> {
  const tool = options.canvasActions.find((action) => action.name === 'canvas_add_object');
  if (!tool) throw new Error('canvas_add_object is not advertised to this turn');
  const result = await tool.run(args) as { error?: string } | undefined;
  if (result?.error) throw new Error(`canvas_add_object refused the fixture: ${result.error}`);
}

/** The turn's opening facts, as `runCreationCanvasAi` builds them for the shared run. */
function turnState(options: CanvasTurnOptions): CanvasTurnState {
  return newCanvasTurnState({
    prompt: options.prompt,
    notices: options.notices,
    actions: options.canvasActions,
    canvasSnapshot: options.canvasSnapshot,
    ...(options.conversation ? { conversation: options.conversation } : {}),
    ...(options.participant ? { participant: options.participant } : {}),
  });
}

/** What the shared run does with a finished answer: save the reply through the turn's port, then run the turn's tail. */
async function settleFinished(options: CanvasTurnOptions, state: CanvasTurnState, answer: string): Promise<string> {
  await options.runPersistence?.sendMessages(options.runKey, [{ role: 'assistant', content: answer }]);
  await options.afterSettle?.({ kind: 'finished', answer, aborted: false }, state);
  return answer;
}

/** Answer every turn with `answer` — after `delayMs`, and having staged `object` if given. */
export function answerCanvasTurns(answer: string, { object, delayMs = 0 }: { object?: Record<string, unknown>; delayMs?: number } = {}): void {
  canvasTurnRunner.mockReset();
  canvasTurnRunner.mockImplementation(async (options) => {
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const state = turnState(options);
    if (object) {
      await stageCanvasObject(options, object);
      // The tool accepted it (a refusal throws above), which is what marks a real turn's board as changed.
      state.canvasChanged = true;
    }
    return settleFinished(options, state, answer);
  });
}

/** A fully authored evaluation — passes the tool's empty-shell check. */
export const AUTHORED_EVALUATION = {
  kind: 'evaluation',
  title: 'Canvas evaluation',
  fields: {
    content: 'The board covers the launch plan end to end; the pricing page has no owner yet.',
    verdict: 'Ready for review once pricing has an owner.',
  },
} as const;
