/**
 * The channel between the container's HTTP server and the workforce running in its launcher page (WC-G019).
 *
 * `SessionContainerDO` proxies the cloud `runtime.workforce_*` tools to `POST /workforce/call` with `{ tool, args }`;
 * while a run holds a live workforce (`attach`), the call goes to the page and the answer is the runtime's own
 * `WorkforceToolResult` (`createWorkforceRuntime().call`), untouched — the API maps its refusals onto the contract's codes.
 * With nothing attached the answer is 409 `{ attached: false }`: the caller reads it as "no container run" and answers
 * `workforceNotAttached()`.
 */

export const WORKFORCE_TOOL_PREFIX = 'runtime.workforce_';

export function createWorkforceChannel() {
  let call = null;
  return {
    /** Bind the page's call; returns the function that detaches it (only if it is still the bound one). */
    attach(fn) {
      call = fn;
      return () => { if (call === fn) call = null; };
    },
    attached: () => call !== null,
    /** Answer one `/workforce/call` body (raw JSON text): `{ status, payload }`. */
    async answer(raw) {
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch { /* answered below */ }
      const tool = parsed?.tool;
      if (typeof tool !== 'string' || !tool.startsWith(WORKFORCE_TOOL_PREFIX)) return { status: 400, payload: { detail: 'tool must be a runtime.workforce_* tool' } };
      const args = parsed.args !== undefined && typeof parsed.args === 'object' && parsed.args !== null ? parsed.args : {};
      const held = call;
      if (!held) return { status: 409, payload: { attached: false } };
      try {
        return { status: 200, payload: await held(tool, args) };
      } catch (error) {
        return { status: 502, payload: { detail: `the workforce did not answer (${String(error instanceof Error ? error.message : error).slice(0, 200)})` } };
      }
    },
  };
}
