/**
 * Route group: the Insights/replay commerce and data plane (PRD 33). `/api/replay/sites` must stay
 * mounted BEFORE the broader `/api/replay` router so its paths never reach that router's `?site=`
 * middleware.
 */
import type { RouteMountContext } from './appServices';
import { createReplaySiteRoutes } from '../presentation/routes/replaySiteRoutes';
import { createReplayProjectRoutes } from '../presentation/routes/replayProjectRoutes';
import { createCapabilityRoutes } from '../presentation/routes/capabilityRoutes';
import { createReplayOpsGrantRoutes } from '../presentation/routes/replayOpsGrantRoutes';
import { createBacklogDispositionRoutes } from '../presentation/routes/backlogDispositionRoutes';
import { createReplayIngestRoutes } from '../presentation/routes/replayIngestRoutes';
import { createReplayRoutes } from '../presentation/routes/replayRoutes';
import { createReplayHeatmapRoutes } from '../presentation/routes/replayHeatmapRoutes';
import { createReplayExportRoutes } from '../presentation/routes/replayExportRoutes';
import { createReplayAnalysisRoutes } from '../presentation/routes/replayAnalysisRoutes';
import { createReplayPrescriptionRoutes } from '../presentation/routes/replayPrescriptionRoutes';
import { createReplayPageRoutes } from '../presentation/routes/replayPageRoutes';
import { createReplayOpsRoutes } from '../presentation/routes/replayOpsRoutes';
import { createReplayTicketEffectRoutes } from '../presentation/routes/replayTicketEffectRoutes';
import { createReplayMethodSeedRoutes } from '../presentation/routes/replayMethodSeedRoutes';

export function mountReplayInsightsRoutes({ app, db }: RouteMountContext): void {
  // Insights commerce + sites (PRD 33 S6). `/api/replay/sites` must stay mounted
  // BEFORE the broader `/api/replay` router so its paths never reach that router's
  // `?site=` middleware. The project route scopes its middleware to its own path, so
  // it adds nothing to the other `/api/projects` routers.
  app.route('/api/replay/sites',     createReplaySiteRoutes(db));
  app.route('/api/projects',         createReplayProjectRoutes(db));
  app.route('/api/capabilities',     createCapabilityRoutes(db));
  app.route('/api/admin/replay-ops', createReplayOpsGrantRoutes(db)); // superadmin credit grant (D17)
  app.route('/api/admin/backlog-dispositions', createBacklogDispositionRoutes(db)); // PRD 23: dry-run report + explicit apply (superadmin)
  // Insights data plane (PRD 33 S1): the PUBLIC ingest (any origin, cors.ts), the
  // workspace reads (`?site=` must be the caller's), and the operator aggregates.
  app.route('/api/replay-ingest',    createReplayIngestRoutes(db));
  app.route('/api/replay',           createReplayRoutes());
  app.route('/api/replay',           createReplayHeatmapRoutes()); // heatmaps + release compare (S4)
  app.route('/api/replay',           createReplayExportRoutes());  // MP4 export + its runner callbacks (S4b)
  app.route('/api/replay',           createReplayAnalysisRoutes()); // segments, overview, smart events, funnels, flow, AI summaries (S4c)
  app.route('/api/replay',           createReplayPrescriptionRoutes()); // ranked fixes, their actions and verdicts (S4e)
  app.route('/api/replay',           createReplayPageRoutes()); // page review: captures, prompts, previews + runner callbacks (S4f)
  app.route('/api/admin/replay-ops', createReplayOpsRoutes()); // aggregates only (D17)
  app.route('/api/replay',           createReplayTicketEffectRoutes()); // ticket-from-moment effect (S4d)
  app.route('/api/admin/replay-ops', createReplayMethodSeedRoutes(db)); // seed "The method" funnel (S4d, superadmin)
}
