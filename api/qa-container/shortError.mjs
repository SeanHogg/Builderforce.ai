/**
 * Short errors for steps that type into a page. Playwright's message goes on, after its first line, to a call log that
 * quotes the typed text and the elements around it; what is reported is the first line only.
 *
 * Shared with qa-e2e (`src/bf.ts`, `src/persona-login.ts`, `src/explorer-engine.ts`), which imports it from here because
 * the image's build context is this folder.
 */

/** A successful answer's JSON. The parser's own message quotes the body, so a malformed one is reported by its route only. */
export async function readJson(res, route) {
  try {
    return await res.json();
  } catch {
    throw new Error(`${route} → ${res.status}: the body is not JSON`);
  }
}

export function firstLine(error) {
  return (error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 400);
}

/** Run a step; when it fails, throw what could not be done and the first line of the reason. */
export async function withShortError(failed, step) {
  let reason;
  try {
    return await step();
  } catch (error) {
    reason = firstLine(error);
  }
  throw new Error(`${failed}: ${reason}`);
}

/** Type into a login field. */
export function typeInto(field, name, value) {
  return withShortError(`The ${name} field could not be filled`, () => field.fill(value));
}
