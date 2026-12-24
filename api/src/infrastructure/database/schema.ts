/**
 * Drizzle schema — the barrel.
 *
 * The definitions live in `./schema/<context>.ts`, one file per bounded
 * context. This file re-exports all of them so the ~390 modules that
 * `import { … } from '…/database/schema'` — and `drizzle.config.ts` — keep
 * working unchanged.
 *
 * Add a NEW table to the context file it belongs to, not here.
 */

export * from './schema/kernel';
export * from './schema/identity';
export * from './schema/finance';
export * from './schema/delivery';
export * from './schema/agents';
// Own Model registry — tenant models, model artifacts, evals, chunked uploads (0211 / 1422 / 1425).
export * from './schema/models';
export * from './schema/canvas';
export * from './schema/commerce';
export * from './schema/governance';
export * from './schema/platform';
export * from './schema/integrations';
export * from './schema/growth';
// Daily AI Brief — the research library + published issues (growth content, own module; migration 1375).
export * from './schema/aiBrief';
export * from './schema/hiring';
export * from './schema/people';
export * from './schema/investor';
export * from './schema/revenue';
export * from './schema/support';
export * from './schema/operations';
// The seventeenth seat: entity formation, jurisdiction registration, IP and the
// matters counsel is arguing — plus the co-founder matching that leads to the
// first of them. See `schema/legal.ts`.
export * from './schema/legal';
export * from './schema/search';
export * from './schema/discovery';
// Synchronization — the batch push/pull protocol's delivery tables (migration 1247).
export * from './schema/sync';
// Run outcomes — PRD 41 §D1 training data on the operational endpoint (1342 / 0032).
export * from './schema/runOutcomes';
// Operations page last-run record — operational endpoint (1383 / 0036).
export * from './schema/operationRuns';
export * from './schema/tenantStorageUsage';
// API wallet funding settings + statement sends (1395 / 1396).
export * from './schema/apiWallet';
// Run deltas — PRD 41 §C14 what a run changed, per repository, with finding vectors (1344).
export * from './schema/runDeltas';
