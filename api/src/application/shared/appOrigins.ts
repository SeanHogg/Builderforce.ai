/**
 * THE WEB APP'S OWN ORIGINS — one list, shared by CORS (`presentation/middleware/cors.ts`),
 * the sign-in return origin and every checkout return URL (`trustedReturnUrl`).
 *
 * Lives under `application/shared` so use cases can name "which pages are the app"
 * without importing from the presentation layer; `cors.ts` re-exports `appOrigins`.
 */

export const DEV_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:5173', 'http://127.0.0.1:5173'];

export const DEFAULT_APP_ORIGIN = 'https://builderforce.ai';

/**
 * The web app's own origins: the configured `CORS_ORIGINS` list and local dev. There is
 * no first-party app beside the apex any more: `studio.builderforce.ai` was folded into
 * the canvas and only redirects to the apex, so it is not an origin that calls the API,
 * takes a sign-in or receives a checkout. For where the APP must be named rather
 * than any caller, such as the `frame-ancestors` of a page only the app may
 * embed, or where a sign-in or a checkout may return to. A `*` entry is dropped,
 * since "any origin" is never a valid answer to "which page is the app".
 */
export function appOrigins(corsOrigins: string | undefined, includeDev = true): string[] {
  const configured = (corsOrigins ?? DEFAULT_APP_ORIGIN).split(',').map((s) => s.trim()).filter((s) => s && s !== '*');
  const apexes = configured.length ? configured : [DEFAULT_APP_ORIGIN];
  return [...new Set([...apexes, ...(includeDev ? DEV_ORIGINS : [])])];
}

/** True for the local development environments (`ENVIRONMENT=development|local`, as in `.dev.vars`). */
export function isDevEnvironment(environment: string | undefined): boolean {
  return environment === 'development' || environment === 'local';
}
