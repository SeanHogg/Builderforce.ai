import { useRef } from 'react';
import type { CanvasTurnScope } from '@/lib/canvasTurnScope';

/**
 * The per-turn records the Brain's tools read MID-TURN. Refs rather than state: they are
 * read inside tool handlers the loop calls from closures that must see the CURRENT value,
 * and a re-render per tool call would rebuild the whole action list underneath the loop
 * that is walking it.
 *
 *  - `inFlightUseCaseIdRef`: the executive contract THIS turn is running, read off the
 *    prompt when the run starts — what lets `canvas_prepare_executive_use_case` recover
 *    from a model that mistypes the one argument it was given.
 *  - `inFlightRequestRef`: the request text THIS turn is answering (the composer draft is
 *    cleared when a turn starts, so it is the only record of what was asked). Set at the
 *    start of the turn, cleared when it ends; read by tools that route on the request.
 *  - `turnScopeRef`: what the tools remember for this turn only (builds created, tools that
 *    failed). A fresh scope while a turn runs, NULL outside one (so a tool run between turns
 *    records nothing that could leak into the next turn; see
 *    `canvasTurnLifecycle`).
 *  - `turnToolCallsRef`: every tool this turn actually CALLED, by advertised name. Cleared
 *    at the start of every turn beside the trace. It is what makes
 *    `ExecutiveCanvasWorkflow.requiredTools` an enforcement rather than a sentence.
 */
export function useCanvasTurnRefs() {
  const inFlightUseCaseIdRef = useRef<string | null>(null);
  const inFlightRequestRef = useRef<string>('');
  const turnToolCallsRef = useRef<Set<string>>(new Set());
  const turnScopeRef = useRef<CanvasTurnScope | null>(null);
  return { inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, turnToolCallsRef };
}
