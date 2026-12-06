import { addonRecorderFor } from '../../purchaseRegistry';
import { markDiscountRedeemed } from '../../../tenant/discountCodeService';
import { recordReferralConversion } from '../../../sales/recordReferralConversion';
import { ack, type WebhookHandler } from '../types';

/**
 * The subscription / add-on / payment events: a recurring add-on of its own flow
 * (Business Phone, a Spawn membership) is recorded by that flow and never reaches
 * the plan transition; everything else moves the workspace plan through
 * `TenantService.handleWebhookEvent`, records a referral conversion, and redeems
 * a discount on activation.
 *
 * A failure answers 500 so the provider retries. Cancelling a subscription does
 * NOT remove the card-validation profile: free tenants keep it for metered
 * OpenRouter usage and may remove it explicitly from /pricing.
 */
export const applyPlanOrAddon: WebhookHandler = async ({ event, env, db, tenantService }) => {
  try {
    if (event.purchaseKind) {
      const record = addonRecorderFor(event.purchaseKind);
      const processed = record ? await record(db(), env, event) : false;
      return ack(processed);
    }
    await tenantService.handleWebhookEvent(event);
    await recordReferralConversion(db(), env, event);
    if (event.type === 'subscription.activated' && event.discountRedemptionId) {
      if (!event.tenantId) throw new Error('Discount activation webhook is missing signed tenant metadata');
      await markDiscountRedeemed(db(), event.tenantId, event.discountRedemptionId);
    }
  } catch (err) {
    return {
      kind: 'failure',
      message: 'Processing failed',
      cause: err,
      operation: 'handleWebhookEvent',
      logMessage: '[webhook] handleWebhookEvent failed:',
    };
  }
  return ack(true);
};
