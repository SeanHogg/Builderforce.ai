/**
 * POST /api/webhooks/payment
 *
 * Receives raw webhook payloads from the active payment provider.
 * This route MUST NOT parse the body — signature verification requires the raw bytes.
 * Mounted BEFORE the JSON body-parser middleware in index.ts.
 *
 * The route is a translator and nothing more: it hands the raw body to the
 * application port (`createPaymentWebhookPort`), whose event registry decides what
 * each event type does, and turns the receipt into an HTTP answer. It imports no
 * infrastructure and carries no per-event branches.
 */

import { Hono } from 'hono';
import type { Env, HonoEnv } from '../../env';
import { InternalError } from '../../domain/shared/errors';
import { failResponse } from '../middleware/errorResponse';
import type { TenantService } from '../../application/tenant/TenantService';
import { requestDb } from '../../application/shared/dbHandle';
import { createPaymentWebhookPort } from '../../application/billing/paymentWebhook/receivePaymentWebhook';
import type { PaymentWebhookProvider } from '../../application/billing/paymentWebhook/types';

const SOURCE = 'presentation/routes/webhookRoutes.ts';

export function createWebhookRoutes(
  tenantService: TenantService,
  paymentProvider: PaymentWebhookProvider,
): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  const port = createPaymentWebhookPort({ paymentProvider, tenantService });

  /**
   * POST /payment
   * Provider posts here after checkout completion, renewal, cancellation, etc.
   * Returns 200 quickly — processing happens synchronously but is idempotent.
   */
  router.post('/payment', async (c) => {
    // Read raw body before any JSON parsing
    const rawBody = await c.req.text();
    const signatureHeader =
      c.req.header('Stripe-Signature') ??     // Stripe
      c.req.header('X-Helcim-Signature') ??   // Helcim
      c.req.header('X-Signature') ??           // generic fallback
      '';

    const receipt = await port.receive({
      rawBody,
      signatureHeader,
      env: c.env as Env,
      db: () => requestDb(c),
    });

    switch (receipt.kind) {
      case 'invalid_signature':
        return c.json({ error: 'Invalid signature' }, 401);
      case 'failure':
        return failResponse(c, new InternalError(receipt.message, { cause: receipt.cause }), {
          source: SOURCE,
          operation: receipt.operation,
          context: { logMessage: receipt.logMessage },
        });
      case 'json':
        return c.json(receipt.body);
    }
  });

  return router;
}
