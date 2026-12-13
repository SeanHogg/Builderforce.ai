/**
 * The ONE authenticated transport a host gives the workforce's platform clients (agent memory, checkpoints, inbox):
 * `path` is an API path (`/api/workforce/memory?...`), the host's authenticated client adds the origin and the session.
 * It answers the status and the parsed body; it THROWS only when the request could not be made at all.
 */
export type FetchJson = (path: string, init?: RequestInit) => Promise<{ status: number; body: unknown }>;

/**
 * The ONE reading of a platform answer as {@link FetchJson}'s `{ status, body }`: an empty body is `null`, anything else
 * must be JSON — a body that is not JSON THROWS with the status and why (never a bare `SyntaxError`), since an answer a
 * host cannot read is a failure to report, not an empty success. Every host's transport (the web page's, the VS Code
 * host's, the session container's) reads its response through this.
 */
export async function readJsonResponse(response: { status: number; text(): Promise<string> }): Promise<{ status: number; body: unknown }> {
  const text = await response.text();
  if (!text) return { status: response.status, body: null };
  try {
    return { status: response.status, body: JSON.parse(text) as unknown };
  } catch (error) {
    throw new Error(`The platform answered ${response.status} with a body that is not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}
