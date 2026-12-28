/**
 * policy/guards/runGuards — one run's guards session: the A3 progress detector, the D1 verifier
 * cascade, the D7 post-edit check and the D8 read-only port, holding the levers' state across a
 * step boundary as the contract's `LoopGuardState`.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

import { isProgressBookkeeping } from "@builderforce/agent-tools";
import { ProgressDetector, progressSteerNote, progressTraceStep, type ProgressAction } from "@builderforce/agent-tools/run-guards";
import type { DifficultyFeatures } from "@builderforce/difficulty-router";
import type { TierLadder } from "@builderforce/run-policy";
import type { LoopGuardState, RunState, TurnEditsState } from "../../contract.js";
import type { GuardsHook, PolicyContext, PolicyToolCall } from "../hooks.js";
import { CascadeSession } from "./cascade.js";
import { isAntiPatternRule, verifyAfterEdit, withPostEditNote } from "./postEdit.js";
import type { VerifyError } from "./sourcePolicy.js";
import { isReadOnlyCloudTool } from "./readOnly.js";
import { LINKED_WORK_OPEN } from "../finish/index.js";
import type { GuardLevers, GuardPorts } from "./ports.js";
import { ForcedLadder, ladderTurn } from "./forced/ladder.js";
import type { ForcedTurnResult } from "./forced/types.js";
import { BLOCKER_BRIEF, REPORT_BLOCKER_TOOL } from "./forced/blocker.js";

const QUESTION_TOOL_ROUNDS = 6;
const ANSWER_DUE_NOTE = "Answer the question now using the evidence collected. State what could not be established. Do not call more tools.";

/** The saved turn's post-edit checks: absent ⇒ none; a checkpoint that saved the whole verdicts (an array) folds to the same pair. */
function restoreTurnEdits(saved: TurnEditsState | { errors: VerifyError[] }[] | undefined): TurnEditsState {
  if (!saved) return { count: 0, errors: [] };
  if (Array.isArray(saved)) return { count: saved.length, errors: saved.flatMap((verdict) => verdict.errors) };
  return { count: saved.count, errors: [...saved.errors] };
}

/** A guards session for one run: the levers' state plus the turn's D7 edit verdicts. */
export class RunGuards {
  private answerTurns: number;
  readonly cascade: CascadeSession;
  private readonly progress: ProgressDetector | null;
  /** A surface's forced-turn ladder (`GuardPorts.progress.turns`); null ⇒ A3's trips keep their generic handling. */
  private readonly forced: ForcedLadder | null;
  private readonly bind: GuardPorts["progress"];
  /** The saved state said the run was finishing (read before any ladder is bound: a resumed tick asks for its tail first). */
  private readonly resumedFinishing: boolean;
  private readonly postEdit: boolean;
  private readonly levers: GuardLevers;
  /** A3's `finish`: the next turn offers no tools — the run's final report. */
  private finishDue: boolean;
  private blockerTurn: LoopGuardState["blockerTurn"];
  /** This turn's post-edit checks — the D1 code unit's verifier (persisted: a tick that ends mid-turn carries them). */
  private turnEdits: TurnEditsState;
  /** The request asks a question (decided at the run's first build, then persisted): its tool rounds are counted. */
  private readonly question: boolean;
  /** D7: the sandbox checks' failures from the last turn, for the next turn's tail. */
  private checksNote = "";
  /** Moves UP the tier ladder this run (D1's failed verdicts, A3's second trip) — §8.2. */
  private escalations: number;

  constructor(levers: GuardLevers, resume?: LoopGuardState, ports: GuardPorts = {}, question = false) {
    this.levers = levers;
    this.question = question || resume?.question === true;
    this.turnEdits = restoreTurnEdits(resume?.turnEdits);
    this.answerTurns = resume?.answerTurns ?? 0;
    this.cascade = new CascadeSession(!!levers.d1_verifier_cascade, resume?.cascade, {
      shouldSkipWeakAttempt: ports.cascade?.shouldSkipWeakAttempt
        ? (f) => ports.cascade!.shouldSkipWeakAttempt!({ actionType: f.actionType, priorWeakPassRate: f.priorWeakPassRate } as DifficultyFeatures)
        : undefined,
      weakPassRate: ports.cascade?.weakPassRate,
      escalateThinkLevel: ports.cascade?.escalateThinkLevel,
      defaultThinkLevel: ports.cascade?.defaultThinkLevel,
      recordOutcome: ports.cascade?.recordOutcome
        ? (row) => ports.cascade!.recordOutcome!({ ...row, features: row.features as DifficultyFeatures })
        : undefined,
    });
    const bind = ports.progress;
    this.bind = bind;
    this.progress = levers.a3_progress_detector
      ? new ProgressDetector(resume?.progress, {
          isReadOnly: bind?.isReadOnly ?? ((tool) => isReadOnlyCloudTool(tool)),
          isBookkeeping: isProgressBookkeeping,
          ...(bind?.isUnscopedMutation ? { isUnscopedMutation: bind.isUnscopedMutation } : {}),
          ...(bind?.isPlatformProgress ? { isPlatformProgress: bind.isPlatformProgress } : {}),
          ...(bind?.expectsChange ? { expectsChange: bind.expectsChange } : {}),
        })
      : null;
    // The budgets (plan, change, circling) are the run policy's and hold whether or not A3's detector is on.
    this.forced = bind?.turns ? new ForcedLadder({ ...resume?.forced }, (note) => this.progress?.setSteer(note), bind, bind.turns) : null;
    this.postEdit = !!levers.d7_deterministic_handlers;
    this.finishDue = resume?.finishDue === true;
    this.blockerTurn = resume?.blockerTurn;
    this.resumedFinishing = resume?.forced?.finishing === true;
    this.checksNote = resume?.checksNote ?? "";
    this.escalations = resume?.escalations ?? 0;
  }

  /** The volatile-tail sections this turn carries (empty strings drop out). */
  tailSections(): string[] {
    // A finishing run's brief is the whole say of its turns: no steer rides along.
    return [this.finishDue && this.answerTurns >= QUESTION_TOOL_ROUNDS ? ANSWER_DUE_NOTE : "",
      this.finishing || this.resumedFinishing ? "" : this.progress?.steerNote() ?? "", this.cascade.steerNote(), this.checksNote];
  }

  /** The forced-turn ladder's decision for this step, or nothing when none is bound. */
  async forcedTurn(ctx: PolicyContext, env: Parameters<NonNullable<GuardsHook["forcedTurn"]>>[1], ports: GuardPorts): Promise<ForcedTurnResult | undefined> {
    if (this.forced) return ladderTurn(this.forced, ctx, env, ports.onEvent);
    if (!this.finishDue || this.blockerTurn !== "due" || !ports.unverifiedChangeTools) return undefined;
    this.blockerTurn = "spent";
    const selected = await env.select();
    const edits = selected.filter((tool) => ports.unverifiedChangeTools?.includes(tool.function.name));
    if (ctx.state.writtenPaths.length > 0 || !edits.length) return { selected };
    this.finishDue = false;
    this.progress?.setSteer(undefined);
    return {
      selected,
      menu: { tools: [...edits, REPORT_BLOCKER_TOOL], toolChoice: "required", tail: [`Make the smallest useful requested edit now. ${BLOCKER_BRIEF}`] },
    };
  }

  /** A finish turn was decided: sticky for the rest of the run. */
  get finishing(): boolean {
    return this.forced?.finishing === true;
  }

  /** D1: the reasoning levers for a turn, raised while a unit is escalated. */
  reasoning(base: { thinkLevel?: string } | undefined): { thinkLevel?: string } | undefined {
    return this.cascade.execParams(base);
  }

  /** D1 + D2: the first tick's starting model (weak-first unless the router says skip). */
  seedModel(state: RunState["model"], a: { strict: boolean; ladder: TierLadder; features: DifficultyFeatures }): Promise<RunState["model"]> {
    return this.cascade.seed(state, a);
  }

  /** What the guards persist across a step boundary (the contract's `LoopGuardState`). */
  snapshot(): LoopGuardState {
    return {
      ...(this.answerTurns ? { answerTurns: this.answerTurns } : {}),
      ...(this.progress ? { progress: this.progress.snapshot() } : {}),
      // The cascade's seed facts serve A3's escalation too; with both levers off nothing persists.
      ...(this.cascade.on || this.progress ? { cascade: this.cascade.snapshot() } : {}),
      ...(this.finishDue ? { finishDue: true as const } : {}),
      ...(this.blockerTurn ? { blockerTurn: this.blockerTurn } : {}),
      ...(this.forced && Object.keys(this.forced.state).length > 0 ? { forced: { ...this.forced.state } } : {}),
      ...(this.checksNote ? { checksNote: this.checksNote } : {}),
      ...(this.escalations ? { escalations: this.escalations } : {}),
      ...(this.question ? { question: true as const } : {}),
      ...(this.turnEdits.count > 0 ? { turnEdits: { count: this.turnEdits.count, errors: [...this.turnEdits.errors] } } : {}),
    };
  }

  /** Whether a call only reads (D8): the kernel's `isReadOnly` port. */
  isReadOnly(name: string): boolean {
    return this.levers.d8_parallel_tool_calls ? isReadOnlyCloudTool(name) : false;
  }

  /**
   * D7: check an edit the moment it lands; only a failure reaches the model, as one
   * note on that tool result. The verdict also feeds the D1 code unit's verifier.
   */
  async checkEdit(call: PolicyToolCall, data: unknown, ports: GuardPorts): Promise<unknown> {
    if (!this.postEdit && !this.cascade.on && !ports.antiPatternAdvisories) return data;
    const verdict = await verifyAfterEdit(call, data, {
      read: ports.read, bound: ports.bound, antiPatternsOnly: !this.postEdit && !this.cascade.on,
    });
    if (!verdict) return data;
    // Anti-pattern findings are advisories: they reach the model as a note, never the D1 verifier.
    const advisories = verdict.errors.filter((error) => isAntiPatternRule(error.ruleId));
    const verifierErrors = verdict.errors.filter((error) => !isAntiPatternRule(error.ruleId));
    if (this.postEdit || this.cascade.on) this.turnEdits = { count: this.turnEdits.count + 1, errors: [...this.turnEdits.errors, ...verifierErrors] };
    if (this.postEdit) return withPostEditNote(data, verdict);
    if (!ports.antiPatternAdvisories) return data;
    return withPostEditNote(data, { ...verdict, errors: advisories, ok: advisories.length === 0 });
  }

  /**
   * D1: fold a finish attempt's gate verdict into the cascade; returns the block the
   * kernel reads. The finish hook calls this after its own gates.
   */
  async finish(verdict: { block: string | null; reason?: string }, step: number, ports: GuardPorts): Promise<string | null> {
    if (!this.cascade.on) return verdict.block;
    const v = verdict.block
      ? { passed: false, verifier: `finish_gates:${verdict.reason ?? "blocked"}`, reason: verdict.block, inconclusive: verdict.reason === "branch_ci_pending" || verdict.reason === "children_running" || verdict.reason === LINKED_WORK_OPEN }
      : { passed: true, verifier: "finish_gates" };
    await this.judge("finish", v, step, ports);
    return verdict.block;
  }

  /** The turn ended: fold the turn's edits into the cascade and trip A3 if stuck. */
  async endTurn(step: number, ports: GuardPorts): Promise<void> {
    this.checksNote = "";
    if (this.question && ++this.answerTurns >= QUESTION_TOOL_ROUNDS) {
      this.finishDue = true;
      await this.record(ports, { tool: "answer_due", detail: { turns: this.answerTurns }, result: ANSWER_DUE_NOTE }, step);
      return;
    }
    if (this.turnEdits.count > 0) {
      const { errors } = this.turnEdits;
      this.turnEdits = { count: 0, errors: [] };
      const staticVerdict = errors.length
        ? { passed: false, verifier: "changed_files", reason: errors.slice(0, 5).map((e) => `${e.path}${e.line ? `:${e.line}` : ""} ${e.message}`).join("; ") }
        : { passed: true, verifier: "changed_files" };
      // With a sandbox the project's own checks also judge the turn: a stronger
      // verifier than the static read of each file.
      const checks = ports.checks ? await ports.checks().catch(async (error: unknown) => {
        await this.record(ports, { tool: "checks_failed", detail: {}, result: String(error) }, step);
        return null;
      }) : null;
      if (checks?.steer && this.postEdit) this.checksNote = checks.steer;
      const verdict = checks && !checks.passed && staticVerdict.passed
        ? { passed: false, verifier: checks.verifier, ...(checks.reason ? { reason: checks.reason } : {}) }
        : staticVerdict;
      await this.judge("code_edit", verdict, step, ports);
    }
    this.cascade.endTurn();
    // A child's report that reached the run outside a call (an inbox message): its files are the run's writes.
    for (const report of this.bind?.childReports?.() ?? []) this.progress?.observeChildReport(report);
    const action = this.progress?.endTurn();
    if (action) await this.onTrip(action, ports, step);
  }

  /** Leave a row on the run's timeline. A surface that binds the forced-turn ladder is told the step as well. */
  private async record(ports: GuardPorts, row: { tool: string; detail: Record<string, unknown>; result: string }, step: number): Promise<void> {
    if (this.forced) await ports.onEvent?.(row, { step });
    else await ports.onEvent?.(row);
  }

  private async judge(kind: "finish" | "code_edit", verdict: { passed: boolean; verifier: string; reason?: string; inconclusive?: boolean }, step: number, ports: GuardPorts): Promise<void> {
    const model = ports.model;
    if (!model) return;
    const before = model.get();
    const features = ports.features?.(step, undefined) ?? { actionType: "other" };
    const after = await this.cascade.verdict(before, kind, verdict, {
      ladder: ports.ladder?.() ?? ports.cascade?.ladder ?? { candidates: [], rankOf: () => 1 },
      attemptModel: ports.resolvedModel?.(),
      features: { actionType: this.cascade.featuresActionType(features.actionType ?? "other") },
    });
    if (after === before) return;
    model.set(after);
    if (!verdict.passed) this.escalations += 1;
    await this.record(ports, {
      tool: "model.escalated",
      detail: { step, unit: kind, verifier: verdict.verifier, passed: verdict.passed, from: before.model ?? ports.resolvedModel?.() ?? null, to: after.model ?? null },
      result: verdict.passed
        ? `${kind} passed — back to ${after.model}`
        : `${kind} failed ${verdict.verifier} — escalated to ${after.model}`,
    }, step);
  }

  private async onTrip(action: ProgressAction, ports: GuardPorts, step: number): Promise<void> {
    let outcome: string = action.kind;
    if (action.kind !== "advisory" && this.forced) {
      // The surface's ladder acts on a trip: a steer rides the next turn's opening; an escalation or finish waits for a later
      // turn's menu (`forced/ladder.ts`), where it becomes a forced turn. The row is the one shared mapping, unembellished.
      if (action.kind === "escalate" || action.kind === "finish") this.forced.hold(action);
      const s = progressTraceStep(action);
      await this.record(ports, { tool: s.label, detail: s.args, result: s.result }, step);
      return;
    }
    if (action.kind === "advisory") {
      // B1 readiness / B4 batching: a one-off steer, never a ladder trip — no finish, no
      // escalation. The note rides the next turn's tail (the detector's steer, shown for
      // one turn and persisted across a durable tick), as the editor host does. Still a
      // row on the timeline (the one mapping every host traces through).
      this.progress?.setSteer(action.note);
      const s = progressTraceStep(action);
      await this.record(ports, { tool: s.label, detail: s.args, result: s.result }, step);
      return;
    }
    if (action.kind === "escalate") {
      const model = ports.model;
      const ladder = ports.ladder?.() ?? ports.cascade?.ladder;
      const next = model && ladder ? this.cascade.escalate(model.get(), ladder, ports.resolvedModel?.()) : null;
      if (next && model) {
        model.set(next);
        this.escalations += 1;
      } else {
        // Nothing stronger to move to (or the run is pinned): a second steer, on the same model —
        // the run keeps its chance to finish the work; the third trip ends it on its own report.
        // Never a question for the human (VS Code chat #157440).
        this.progress?.setSteer(progressSteerNote(action.signal, action.trip, false));
        outcome = "steer";
      }
    } else if (action.kind === "finish") {
      // The next turn offers no tools (`finalTurn`) and its tail carries the detector's note
      // (its steer) — the verified wrap-up or the ladder's last rung — so the model reports
      // and the run ends. Never an escalation, never a question for the human.
      this.finishDue = true;
      if (!action.verified && ports.unverifiedChangeTools && !this.blockerTurn) this.blockerTurn = "due";
    }
    // The same mapping as the advisory; this host records the outcome it took and the model.
    const s = progressTraceStep(action, {
      outcome,
      detail: { trip: action.trip, signal: action.signal, outcome, model: ports.model?.get().model ?? null },
    });
    await this.record(ports, { tool: s.label, detail: s.args, result: s.result }, step);
  }

  /** A3's `finish`: whether the next turn is the run's final report (no tools). A peek — {@link finalTurnDone} spends it. */
  get finalTurnDue(): boolean {
    return this.finishDue;
  }

  /** The final turn was answered: the finish is spent. */
  finalTurnDone(): void {
    this.finishDue = false;
  }

  /** A3: what the turn said, judged against what its calls did (WS8p). */
  noteTurnText(text: string): void {
    this.progress?.noteTurnText(text);
  }

  /** A3: every dispatched call is observed by the progress detector (when on). */
  observe(call: PolicyToolCall, result: unknown, isError?: boolean): void {
    // A parked call never ran (a control signal), so it is nothing to observe.
    if (result && typeof result === "object" && (result as { control?: unknown }).control) return;
    // The detector reads the outcome shape ({ data, isError? }), not the raw tool
    // result — wrap the dispatched result as the observed data. A surface's text results (a budgeted string) are data too.
    this.progress?.observe(call.name, call.args, { data: result, ...(isError ? { isError: true } : {}) });
  }
}
