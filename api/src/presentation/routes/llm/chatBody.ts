/** Read a chat-completions body: the request, or the 400 that answers a body without messages. */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { RequestValidationError } from '../../../domain/shared/errors';
import { ChatCompletionBody, gatewayRefusalBody, parseGatewayBody } from '../llmRoutes.schemas';

const MESSAGES_REQUIRED = 'messages array is required';

export async function readChatBody(c: Context<HonoEnv>): Promise<ChatCompletionRequest | Response> {
  // Loose on purpose: every SDK field (tools, response_format, temperature, vendor
  // extras…) rides through to the vendor untouched — see llmRoutes.schemas.ts.
  const parsed = await parseGatewayBody(c, ChatCompletionBody);
  if (parsed instanceof RequestValidationError) return c.json(gatewayRefusalBody(parsed, MESSAGES_REQUIRED, 'messages'), 400);
  if (!parsed.messages?.length) return c.json({ error: MESSAGES_REQUIRED }, 400);
  return { ...parsed, messages: parsed.messages };
}
