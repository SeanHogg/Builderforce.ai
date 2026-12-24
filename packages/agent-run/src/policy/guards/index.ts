/**
 * policy/guards — the A3 progress detector, the D1 verifier cascade, the D7 post-edit
 * check and the D8 parallel-reads port, wired onto the kernel's hooks in one place.
 *
 * Owned by WS2d. Ports the cloud's retired per-tick `LoopGuards` behind the
 * `GuardsHook` contract `policy/hooks.ts` names. Each lever the source switched on
 * (`a3_progress_detector`, `d7_deterministic_handlers`, `d1_verifier_cascade`,
 * `d8_parallel_tool_calls`) is a constructor input here, read from `RunPolicy.levers` —
 * the host resolves which are on through `@builderforce/cost-levers`, never by branching
 * on `RunPolicy.entryPoint`. Lever off ⇒ that part is inert.
 *
 * The engine's model-hand-off, difficulty-router, DB-telemetry and sandbox couplings
 * arrive as optional PORTS a surface binds with {@link createGuardsHook}; absent, that
 * part is inert. The guard STATE a run carries across a step boundary is the contract's
 * `LoopGuardState`, mirrored field-for-field from the source.
 *
 * This is the public barrel: the session (`runGuards.ts`), the per-run session map and
 * RunState binding (`session.ts`), the turn's brief note (`turnNote.ts`) and the hook
 * factory (`hook.ts`) each live in their own file.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and
 * Node.
 */

import { RunGuards } from "./runGuards.js";

export { guardLeversOf, type GuardLevers, type GuardPorts } from "./ports.js";
export { FINISH_RECORD_BRIEF, FINISH_RECORD_TURNS, PROGRESS_FORCED_LABEL } from "./forced/briefs.js";
export type { ForcedLadderState, ForcedTurn, ForcedTurnResult, ProgressBinding, ProgressFacts, ProgressTurnOptions } from "./forced/types.js";
export { RunGuards };
export { guardsTurnNote } from "./turnNote.js";
export { createGuardsHook, guardsHook } from "./hook.js";

export { RunGuards as GuardsSession };
