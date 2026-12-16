/**
 * The per-spawn model seam: which model a sub-agent runs on, decided per spawn by its OWNER in spawn order. Production passes
 * nothing, so every child runs on its owner's model exactly as before ({@link sameChildModel}); the pipeline bench passes a
 * seam that gives the n-th child its own recorded lane (`BENCH_LANES.child(n)`), so a child's turns never interleave with the
 * owner's ordinals.
 *
 * Generic over the model's shape, so ONE helper serves a transport surface (on-prem's `childRunner`, a `ModelTransport`) and a
 * stream surface (the VSIX host's `stream` port, a Brain stream function) alike.
 *
 * No `node:*` imports, no DOM: compiled into the Worker, the browser and Node.
 */

/** The model the child spawned `spawnIndex`-th (0-based, in spawn order) by one owner runs on, given the owner's. */
export type ChildModelSeam<M> = (spawnIndex: number, parent: M) => M;

/** The production default: a child runs on its owner's model. */
export const sameChildModel = <M>(_spawnIndex: number, parent: M): M => parent;

/**
 * One owner's children, in spawn order: each call is the NEXT child's model (`seam(0, parent)`, then `seam(1, parent)`, ...).
 * Make it once per owner run, never per spawn, or every child would be child 0.
 */
export function childModels<M>(parent: M, seam: ChildModelSeam<M> = sameChildModel): () => M {
  let spawned = 0;
  return () => seam(spawned++, parent);
}
