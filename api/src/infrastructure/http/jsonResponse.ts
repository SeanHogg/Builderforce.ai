import { INVALID_JSON_ERROR } from '../../domain/shared/json';

/**
 * THE JSON `Response` a Durable Object (or any non-Hono handler) returns. Forty-eight
 * hand-built `new Response(JSON.stringify(body), { headers: { 'Content-Type': … } })`
 * each decided the content type and status separately; this is the one place that does.
 */
export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

/** The 400 every DO answers an unreadable JSON body with (see `readJsonBody`). */
export function invalidJsonResponse(): Response {
  return jsonResponse({ ok: false, error: INVALID_JSON_ERROR }, 400);
}
