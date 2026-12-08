/**
 * Route group: founder operations (0469) — collection, signature, payables, data rooms and the
 * founder's own network. The PUBLIC token surfaces come first and carry no auth middleware.
 */
import type { RouteMountContext } from './appServices';
import { createPublicProspectRoutes } from '../presentation/routes/publicProspectRoutes';
import { createFormRoutes, createPublicFormRoutes } from '../presentation/routes/formRoutes';
import { createPollRoutes, createPublicPollRoutes } from '../presentation/routes/pollRoutes';
import { createPublicProofRoutes } from '../presentation/routes/publicProofRoutes';
import { createSignatureRoutes, createPublicSignatureRoutes } from '../presentation/routes/signatureRoutes';
import { createConsentRoutes, createLegalDocumentRoutes, createPublicLegalDocumentRoutes } from '../presentation/routes/legalDocumentRoutes';
import { createDataRoomRoutes, createPublicDataRoomRoutes } from '../presentation/routes/dataRoomRoutes';
import { createInvestorRoutes, createPublicInvestorRoutes } from '../presentation/routes/investorRoutes';
import { createPublicStartupRoutes } from '../presentation/routes/publicStartupRoutes';
import { createWebSurfaceRoutes, createPublicWebSurfaceRoutes } from '../presentation/routes/webSurfaceRoutes';
import { createDeliveryFlowRoutes } from '../presentation/routes/deliveryFlowRoutes';
import { createScenarioRoutes } from '../presentation/routes/scenarioRoutes';
import { createRevenueIntelRoutes } from '../presentation/routes/revenueIntelRoutes';
import { createGrowthOpsRoutes } from '../presentation/routes/growthOpsRoutes';
import { createPracticeOpsRoutes, createPublicSupportRoutes } from '../presentation/routes/practiceOpsRoutes';
import { createAdvisoryRoutes } from '../presentation/routes/advisoryRoutes';
import { createDocumentTemplateRoutes } from '../presentation/routes/documentTemplateRoutes';
import { createPayableRoutes, createPublicInvoiceRoutes } from '../presentation/routes/payableRoutes';
import { createEquityRoutes } from '../presentation/routes/equityRoutes';
import {
  createCofounderRoutes,
  createInvestorUpdateRoutes,
  createPipelineRoutes,
} from '../presentation/routes/founderNetworkRoutes';

export function mountFounderOperationsRoutes(
  { app, db, toolService, auditRunner, taskService }: RouteMountContext,
): void {
  // ── Founder operations (0469) ─────────────────────────────────────────────
  //
  // The two PUBLIC surfaces come first and carry no auth middleware, because
  // both are reached by a human who is not in the workspace: a form is answered
  // by people who are not members — that is the entire point of the primitive —
  // and a signer holds a credential and no session. The row each token resolves
  // to REPORTS its tenant rather than the caller asserting one, which is the
  // `share_token` cross-tenant reason the scope helper declares. Mounting either
  // under the authenticated tree would not make it stricter; it would make the
  // feature impossible.
  // The BUYER's surface. Same shape and same reasoning as the two below it: a person with
  // no account holds a token, and the row it resolves to reports its own tenant. This is
  // what makes a demo something you hand over rather than something you screen-share.
  app.route('/api/public/deals',      createPublicProspectRoutes(db));
  app.route('/api/public/forms',      createPublicFormRoutes(db));
  // The PARTICIPANT's surface — a phone in a room, with no account and no session.
  // Same shape as the responder above and for a stronger reason: a poll that required
  // an account would not be a poll, it would be a survey sent to people who already
  // work here.
  app.route('/api/public/polls',      createPublicPollRoutes(db));
  // Live platform counts — the marketing site's social proof. Real counts only.
  app.route('/api/public/proof',      createPublicProofRoutes(db));
  // The CUSTOMER's invoice, and the checkout they just completed (FO-C2/FO-C4).
  // Same shape again: a person with no account holds a token, and the row it
  // resolves to reports its own tenant. This is what makes an invoice payable.
  app.route('/api/public/invoices',   createPublicInvoiceRoutes(db));
  app.route('/api/public/signatures', createPublicSignatureRoutes(db));
  // A legal-document share link is the same shape again: a token, no session.
  app.route('/api/public/legal-documents', createPublicLegalDocumentRoutes(db));
  // And a data-room share link is the same shape a fourth time: a token, no session
  // — plus the NDA gate, both expiry clocks and the watermark, all enforced inside
  // `dataRoomSharing.ts` rather than at this seam (FO-E2).
  app.route('/api/public/data-rooms', createPublicDataRoomRoutes(db));
  // A COMPANY grant is the same shape a fifth time — one token, no session — and
  // the per-room shares it opens derive from it rather than being minted beside it
  // (IN-2). Every rule is enforced in `companyInvestorAccess.ts` and, under it, in
  // the same `dataRoomSharing.ts` resolve the room's own link flows through.
  app.route('/api/public/investor', createPublicInvestorRoutes(db));
  // The startup DIRECTORY (PRD 19 B2) — listed companies and "express interest".
  // Not a token shape: a directory is read by anyone, so the access predicate is
  // the row's own `is_publicly_listed`, declared with `acrossTenants`.
  app.route('/api/public/startups', createPublicStartupRoutes(db));
  // PRD 19 §9 — the tenant's web surface. The public half carries the tenant in the
  // path because the visitor a landing page exists to convert has no session.
  app.route('/api/public/web', createPublicWebSurfaceRoutes(db));
  app.route('/api/public/practice-ops', createPublicSupportRoutes(db));
  // The workspace halves.
  app.route('/api/forms',             createFormRoutes(db));
  // The FACILITATOR's half of the same store — publish, steer, and read the tally.
  app.route('/api/polls',             createPollRoutes(db));
  app.route('/api/signatures',        createSignatureRoutes(db));
  app.route('/api/legal-documents',   createLegalDocumentRoutes(db));
  app.route('/api/legal-documents',   createConsentRoutes(db));
  // The data room's own share flow, and what the firm actually read.
  app.route('/api/data-rooms',        createDataRoomRoutes(db));
  // The founder's side of the raise: the company as a destination, the projects it
  // owns (IN-1), the investors invited to IT rather than to a room (IN-2), and the
  // fundraising pack, which is `rfpService` company-scoped rather than forked (IN-4).
  app.route('/api/investor',          createInvestorRoutes(db, toolService, auditRunner, taskService));
  app.route('/api/web',               createWebSurfaceRoutes(db));
  app.route('/api/delivery-flow',     createDeliveryFlowRoutes(db));
  app.route('/api/scenarios',         createScenarioRoutes(db));
  app.route('/api/revenue-intel',     createRevenueIntelRoutes(db));
  app.route('/api/growth-ops',        createGrowthOpsRoutes(db));
  app.route('/api/practice-ops',      createPracticeOpsRoutes(db));
  app.route('/api/advisory',          createAdvisoryRoutes(db));
  // The founders' agreement, the IP assignment, the vesting schedule and the NDA —
  // ONE registry, rendered or sent through the signature engine (FO-D5).
  app.route('/api/document-templates', createDocumentTemplateRoutes(db));
  // Receivable and payable, and the three acts a bill has. The approver comes
  // from the session inside the route — never from the body.
  app.route('/api/payables',          createPayableRoutes(db));
  app.route('/api/equity',            createEquityRoutes(db));
  // The sales board as a PROJECTION of the deals, and the one-call stage move
  // that replaces the mirroring instruction in the canvas prompt.
  app.route('/api/pipeline',          createPipelineRoutes(db));
  app.route('/api/cofounder',         createCofounderRoutes(db));
  app.route('/api/investor-updates',  createInvestorUpdateRoutes(db));
}
