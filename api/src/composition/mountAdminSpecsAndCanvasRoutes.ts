/**
 * Route group: platform admin, specs and workflows, and the canvas (creation sessions) with its
 * invite/join doors. The specific `/api/creation-sessions/*` mounts MUST precede the broad canvas
 * router so its `/:id` catch-alls cannot shadow them.
 */
import type { RouteMountContext } from './appServices';
import { sessionWorkFor } from './sessionWorkFor';
import { createOperationsRoutes } from '../presentation/routes/admin/operationsRoutes';
import { createTenantDetailRoutes } from '../presentation/routes/admin/tenantDetailRoutes';
import { createAdminRoutes } from '../presentation/routes/adminRoutes';
import { createSpecRoutes } from '../presentation/routes/specRoutes';
import { createPrdRoutes } from '../presentation/routes/prdRoutes';
import { createWorkflowRoutes } from '../presentation/routes/workflowRoutes';
import { createWorkflowDefinitionRoutes } from '../presentation/routes/workflowDefinitionRoutes';
import { createCreationSessionFolderRoutes } from '../presentation/routes/creationSessionFolderRoutes';
import { createLegacyCanvasToolRoutes } from '../presentation/routes/workforceCanvasToolRoutes';
import { createCanvasInviteLinkRoutes } from '../presentation/routes/canvasInviteLinkRoutes';
import { createCanvasWidgetHostRoutes } from '../presentation/routes/canvasWidgetHostRoutes';
import { createSessionScheduleRoutes } from '../presentation/routes/sessionScheduleRoutes';
import { createSessionAgentRoutes } from '../presentation/routes/sessionAgentRoutes';
import { createSessionAgentRunRoutes } from '../presentation/routes/sessionAgentRunRoutes';
import { createCreationSessionRoutes } from '../presentation/routes/creationSessionRoutes';
import { createCreationSessionTimelineBatchRoutes } from '../presentation/routes/creationSessionTimelineBatchRoutes';
import { createCreationSessionFrontierRoutes } from '../presentation/routes/creationSessionFrontierRoutes';
import { createSessionWorldReplayRoutes } from '../presentation/routes/worldReplayRoutes';
import { createCanvasJoinRoutes } from '../presentation/routes/canvasJoinRoutes';
import { createPublicResumeRoutes } from '../presentation/routes/publicResumeRoutes';
import { resolvePublicResume } from '../application/creation/publicResumeProjection';
import { createSellMotionRoutes } from '../presentation/routes/sellMotionRoutes';

export function mountAdminSpecsAndCanvasRoutes({ app, db }: RouteMountContext): void {
  app.route('/api/admin/operations', createOperationsRoutes());
  app.route('/api/admin/tenants/:tenantId', createTenantDetailRoutes()); // workspace detail drawer + refunds
  app.route('/api/admin',    createAdminRoutes());
  app.route('/api/specs',    createSpecRoutes(db));
  // Spec subresources (versions / freeze / generate / audit). `/api/specs` is the
  // ONE namespace: the parallel `/api/prd/specs/*` mount is gone — no client in
  // the repo ever called it, and two paths for one resource is what made the
  // intended namespace a question in the first place.
  app.route('/api/specs',    createPrdRoutes(db));
  app.route('/api/workflows', createWorkflowRoutes(db));
  app.route('/api/workflow-definitions', createWorkflowDefinitionRoutes(db));
  // Mounted before the broader '/api/creation-sessions' below so the more
  // specific '/folders' path can't be shadowed by that router's own '/:id'.
  app.route('/api/creation-sessions/folders', createCreationSessionFolderRoutes(db));
  // Invite LINKS, mounted ahead of the broad canvas router for the same reason
  // '/folders' is: sharing is its own reason to change, and it must not be reached
  // through that router's '/:id' catch-alls. See `canvasInviteLinkRoutes.ts`.
  app.route('/api/creation-sessions', createCanvasInviteLinkRoutes(db));
  // The board host's widget read — same reason: ahead of the '/:id' catch-alls.
  app.route('/api/creation-sessions', createCanvasWidgetHostRoutes(db));
  // A session's schedule (paid, runs in the cloud) — same reason: ahead of the '/:id' catch-alls.
  app.route('/api/creation-sessions', createSessionScheduleRoutes(db));
  // A session's agents and their runs — same reason: ahead of the '/:id' catch-alls.
  app.route('/api/creation-sessions', createSessionAgentRoutes(db));
  app.route('/api/creation-sessions', createSessionAgentRunRoutes(db));
  // COMPAT ALIAS of `/api/workforce/canvas-tool` for installed clients (removed once they have moved) — ahead of the '/:id' catch-alls.
  app.route('/api/creation-sessions', createLegacyCanvasToolRoutes(db));
  // The batch form of the timeline append (a workforce's chat flush) — same reason: ahead of the '/:id' catch-alls.
  app.route('/api/creation-sessions', createCreationSessionTimelineBatchRoutes(db));
  // The board's reported arc stage (display-only, never versioned) — same reason: ahead of the '/:id' catch-alls.
  app.route('/api/creation-sessions', createCreationSessionFrontierRoutes(db));
  // What really happened on a board, as Agent World events — same reason: ahead of the '/:id' catch-alls.
  app.route('/api/creation-sessions', createSessionWorldReplayRoutes(db));
  app.route('/api/creation-sessions', createCreationSessionRoutes(db, { workFor: sessionWorkFor(db) }));
  // The invitee's half of a canvas invite link, INCLUDING the person who declines to
  // sign up. Unauthenticated by design and therefore never behind `authMiddleware` —
  // it is the one door into the product that a person with no account can open.
  app.route('/api/canvas-join', createCanvasJoinRoutes(db));
  app.route('/api/public/resumes', createPublicResumeRoutes((token) => resolvePublicResume(db, token)));
  // The seller's half of the sell motion: read a call, assemble a trust packet, provision
  // a trial, hand the board off on close. Addressed by board id but owned by the revenue
  // domain, the same way `legalDocumentRoutes` is a legal router rather than more canvas
  // endpoints — see `sellMotionRoutes.ts`.
  app.route('/api/sell-motion', createSellMotionRoutes(db));
}
