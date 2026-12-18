/**
 * Signature verification of an inbound ingress request, per the handler's declared
 * `verify` kind. Used by `dispatchIngressRequest` (ingress.ts); the primitives live
 * in webhookVerification.ts.
 */

import type { HandlerSpec } from './handlerSpec';
import type { ParsedBody } from './ingressRequestInput';
import {
  VERIFY_SECRET_NAME,
  VERIFY_SIGNATURE_HEADER,
  verifyShopifySignature,
  verifySharedSecret,
  verifyStripeSignature,
  verifyTwilioSignature,
} from './webhookVerification';

/** Verify the request per the handler's declared kind. */
export async function verifyIngressRequest(
  handler: HandlerSpec,
  request: Request,
  parsed: ParsedBody,
  secrets: Record<string, string>,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const header = (name: string) => request.headers.get(name);
  // A handler may name its OWN secret — Stripe issues one per endpoint, so the
  // kind's single default name can only ever verify one of several endpoints.
  const secretFor = (kind: Exclude<typeof handler.verify, 'none'>) =>
    secrets[handler.verifySecret ?? VERIFY_SECRET_NAME[kind]] ?? '';

  switch (handler.verify) {
    case 'none':
      return { ok: true };
    case 'twilio':
      return verifyTwilioSignature({
        url: request.url,
        signature: header(VERIFY_SIGNATURE_HEADER.twilio),
        authToken: secretFor('twilio'),
        formParams: parsed.formParams,
        rawBody: parsed.rawBody,
        isForm: parsed.isForm,
      });
    case 'stripe':
      return verifyStripeSignature({
        signature: header(VERIFY_SIGNATURE_HEADER.stripe),
        secret: secretFor('stripe'),
        rawBody: parsed.rawBody,
      });
    case 'shopify':
      return verifyShopifySignature({
        signature: header(VERIFY_SIGNATURE_HEADER.shopify),
        secret: secretFor('shopify'),
        rawBody: parsed.rawBody,
      });
    case 'shared-secret':
      // GitHub's header name is accepted too: a customer wiring a GitHub webhook
      // has no way to rename it, and the payload format is identical.
      return verifySharedSecret({
        signature: header(VERIFY_SIGNATURE_HEADER['shared-secret']) ?? header('x-hub-signature-256'),
        secret: secretFor('shared-secret'),
        rawBody: parsed.rawBody,
      });
  }
}
