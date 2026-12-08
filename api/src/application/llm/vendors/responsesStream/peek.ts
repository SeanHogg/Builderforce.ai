/**
 * In-band failure sniff for a Responses SSE body — see {@link peekResponsesStreamError}.
 */
import { parseSseDataFrames } from '@seanhogg/builderforce-memory/wire';
import { VendorRetryableError, type VendorId } from '../types';
import { errorMessage, type ResponsesStreamEvent } from './events';

/**
 * Tee `body`, read its first chunk, and raise a retryable vendor error when that
 * chunk already carries an in-band failure. Returns the leg to keep reading.
 *
 * Same contract as `executeChatCompletionStream`'s peek: an upstream that answers
 * 200 and then fails must still look like a vendor failure to the cascade, not
 * like a successful empty completion.
 */
export async function peekResponsesStreamError(
  body: ReadableStream<Uint8Array>,
  vendorId: VendorId,
  model: string,
): Promise<ReadableStream<Uint8Array>> {
  const [peek, pass] = body.tee();
  const reader = peek.getReader();
  const { value } = await reader.read();
  reader.cancel().catch(() => undefined);
  const text = value ? new TextDecoder().decode(value) : '';
  if (!text.includes('"error"') && !text.includes('response.failed')) return pass;
  for (const frame of parseSseDataFrames(text)) {
    const event = frame as ResponsesStreamEvent;
    if (event.type === 'response.failed' || event.type === 'error' || event.error) {
      await pass.cancel().catch(() => undefined);
      throw new VendorRetryableError(vendorId, model, 502, `embedded chunk error: ${errorMessage(event).slice(0, 200)}`);
    }
  }
  return pass;
}
