import { buildProfileQuery, withBaseUrl } from "./client-actions-url.js";
import { fetchBrowserJson } from "./client-fetch.js";

const BROWSER_ACTION_TIMEOUT_MS = 20000;

type BrowserQuery = Record<string, string | boolean | undefined>;

/** Query string of the set parameters, in order; empty strings and undefined values are left out. */
export function buildBrowserQuery(params: BrowserQuery): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      query.set(key, String(value));
    }
  }
  const encoded = query.toString();
  return encoded ? `?${encoded}` : "";
}

/** GET a browser-control route. */
export async function getBrowserJson<T>(
  baseUrl: string | undefined,
  route: string,
  query: BrowserQuery,
): Promise<T> {
  return await fetchBrowserJson<T>(withBaseUrl(baseUrl, `${route}${buildBrowserQuery(query)}`), {
    timeoutMs: BROWSER_ACTION_TIMEOUT_MS,
  });
}

/** POST a JSON body to a browser-control route, addressed to a browser profile when one is given. */
export async function postBrowserJson<T>(
  baseUrl: string | undefined,
  route: string,
  body: unknown,
  options: { profile?: string; timeoutMs?: number } = {},
): Promise<T> {
  const url = withBaseUrl(baseUrl, `${route}${buildProfileQuery(options.profile)}`);
  return await fetchBrowserJson<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    timeoutMs: options.timeoutMs ?? BROWSER_ACTION_TIMEOUT_MS,
  });
}
