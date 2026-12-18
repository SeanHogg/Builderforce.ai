/**
 * `@builderforce/agent-tools/standards` — THE engineering standards registry and the text a run reads (D8), served alone so a
 * consumer that needs only them (run-context's envelope block, the pipeline bench) never loads the tool contract's root. Pure,
 * Worker-safe: the closure is these two files and `modelRoles.ts`, none of which imports anything else.
 */
export * from "./engineeringStandards.js";
export * from "./renderStandards.js";
