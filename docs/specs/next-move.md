# Next move: prescriptive guidance

Status: design. Decided by the user on 2026-12-30: guiding a person to their next move is a product differentiator.

## The idea

A chat box waits for a request. Builderforce knows the stage, the open object, what is missing and what just finished, so it can say what to do next, say why, and have it ready.

Free text cannot be predicted well. A choice between known moves can. The method is the one decision models such as TypeSafe's Jev use: state and a typed question go in, a probability for each option comes out, and no text is generated. Jev is a reference for the method. It is a hosted service, so sending it a person's context would need their opt-in, and nothing here depends on it.

## Two questions, kept apart

| Question | Learned from | Used for |
|---|---|---|
| What will this person probably do next? | Which moves people take | What to prepare early |
| What should they do next? | Which moves close a gap or lead to a result | What to recommend |

A product that answers only the first repeats people's habits back to them. The second is the guidance. When they disagree, the recommendation wins the visible place and the likely move is still prepared.

## What exists

- `frontend/src/lib/composerNextSteps.ts`: chips from fixed lists per view, surface and phase. The same person sees the same chips whatever has happened.
- `CanvasPhasePath` and the phase readiness: what a phase is missing.
- `packages/prefetch`: scores registered actions against a request the person has **already sent**, learns from each outcome, and sets a threshold per action. Tier 3 asks a warm local model for the probability of each label.
- `packages/local-inference/src/logprobs.ts`: label probabilities from a local model.

Missing: scoring moves **before** the person types, using state instead of request text, and learning which moves lead to a result.

## Design

One pure module ranks moves. Hosts supply state and render the result.

```
Move      { id, labelKey, promptKey | actionId, sideEffect: read | write, closes?: gap id, prepare?: action id }
MoveState { stage, view, objectKind, gaps[], lastEvent, recentMoves[] }     // ids and counts, never message text
rankMoves(state, moves, calibration) -> [{ id, likely, value, reasonKey }]
```

- **Moves are registry data.** The existing next-step lists, phase gaps and prefetch actions become rows. The fixed lists are the starting order, so a new workspace sees what it sees today.
- **Scoring is deterministic first.** Rules for gaps, then the logistic head `packages/prefetch` already uses. A warm local model may break near ties. No hosted model call is made to choose a suggestion.
- **At most three moves are shown**, each with its reason ("Your survey has 40 answers and no verdict"). Below the threshold, the fixed list is shown and no claim is made.
- **Preparing is read-only.** A likely move may load data, build context or warm the local model's prompt. It stops when the person acts, has a time and battery budget, and spends no paid tokens unless the workspace allows it.
- **Nothing is written, sent or bought until the person chooses it**, whatever the probability.
- **Learning stays in the workspace.** Outcomes recorded: shown, chosen, dismissed, typed something else, and whether the gap closed. Pooling across workspaces is a separate decision.

## Order

1. Record outcomes for today's chips. This is the baseline.
2. `rankMoves` with gap rules, replacing the direct call to `composerNextSteps` on Canvas. Then the editor and Rovr use the same module.
3. Learned scores, tested on recorded outcomes before anyone sees them.
4. Preparing the top read-only move.
5. Local-model prompt warming through `bfi`.

## Done when

Compared with the fixed lists, on recorded use:

- the chosen move is in the three shown more often, and stated probabilities match how often moves are chosen;
- more gaps close per session (the test of guidance, as opposed to prediction);
- time from choosing to first useful output falls;
- prepared work that nobody used is reported, and stays inside its budget.

A step that does not beat the fixed lists is not turned on.
