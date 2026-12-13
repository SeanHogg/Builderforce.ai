/**
 * Build entry (`buildPlugin.mjs` → `plugins/readJson.mjs`, a Node bundle): the ONE reading of a platform answer
 * (`@builderforce/agent-workforce` `readJsonResponse`) for the container's unbundled host code (`modelRelay.mjs`), which
 * cannot import the monorepo's TypeScript source at runtime. `workforceRun.mjs` loads it lazily.
 */
export { readJsonResponse } from '@builderforce/agent-workforce/fetch-json';
