/**
 * ONE runtime version in the container. The plugin bundle inlines `@seanhogg/builderforce-webcontainers/agents` from the
 * api's install (the browser page cannot resolve a bare import, so it cannot be left external), while the launcher the
 * page talks to runs from the container's own install (`package.json`'s exact pin). The two must be the same release or the
 * page and the launcher disagree about the runtime's contract — so the build REFUSES to bundle against another version.
 */
export function runtimePinProblem({ installed, pinned }) {
  if (typeof pinned !== 'string' || !pinned) return 'session-container/package.json does not pin @seanhogg/builderforce-webcontainers';
  if (typeof installed !== 'string' || !installed) return 'the api has no installed @seanhogg/builderforce-webcontainers to bundle';
  return installed === pinned
    ? null
    : `the plugin would bundle @seanhogg/builderforce-webcontainers ${installed} (the api's install) but the container runs ${pinned} (session-container/package.json) — bump the container's pin to ${installed}, or the api's to ${pinned}`;
}
