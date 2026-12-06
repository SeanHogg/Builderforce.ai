import { describe, expect, it } from 'vitest';
import { BATCH_SIZES, TRIAGE_PROJECT_DISPATCH_SHARE } from './batchSizes';
import { TENANT_DISPATCHES_PER_WINDOW } from '../ratelimit/tenantWindows';
import { MAX_PROJECTS_PER_TICK } from '../manager/runManagerSweep';
import { MAX_CANDIDATES_PER_TICK } from '../runtime/autonomousExecutionSweep';
import { MAX_TENANT_DISPATCHES_PER_TICK } from '../runtime/tickDispatchBudget';
import { MAX_TRIAGE_DISPATCHES_PER_RUN, MAX_TRIAGE_PER_RUN } from '../manager/triageStage';
import { MAX_HIRES_PER_PASS } from '../manager/staffUnfilledRole';
import { MAX_FINDINGS_PER_PASS } from '../manager/systemicDiagnosis';
import { MAX_ACTIVE_SITES_PER_RUN } from '../replay/prescriptionSweep';
import { MAX_GRANTED_MERGES_PER_TICK } from '../repos/grantedMergeCohort';
import { MAX_TENANTS_PER_RUN } from '../storage/tenantStorageUsageOperation';
import { MAX_URL_RESOLUTIONS_PER_SWEEP } from '../hiring/resolveBoardUrls';

/** Every `MAX_*_PER_*` constant that used to live in its own file, with the value it had. */
const FORMER_CONSTANTS = {
  MAX_CONNECTIONS_PER_PASS: 500,
  MAX_URL_RESOLUTIONS_PER_SWEEP: 20,
  MAX_AI_SCORES_PER_RUN: 8,
  MAX_ASSIGNMENTS_PER_RUN: 15,
  MAX_DISPATCHES_PER_RUN: 12,
  MAX_AUDITS_PER_RUN: 40,
  MAX_REMEDIATIONS_PER_RUN: 10,
  MAX_HIRES_PER_PASS: 2,
  MAX_FINDINGS_PER_PASS: 2,
  MAX_TRIAGE_PER_RUN: 60,
  MAX_TRIAGE_DISPATCHES_PER_RUN: 10,
  MAX_ACTIVE_SITES_PER_RUN: 2_000,
  MAX_GRANTED_MERGES_PER_TICK: 3,
  MAX_CENSORED_PER_PASS: 2_000,
  MAX_TENANT_DISPATCHES_PER_TICK: 25,
  MAX_TENANTS_PER_RUN: 400,
  MAX_RESUMES_PER_PASS: 200,
} as const;

describe('BATCH_SIZES', () => {
  it('holds every former MAX_*_PER_* constant name, with its former value', () => {
    for (const [name, value] of Object.entries(FORMER_CONSTANTS)) {
      expect(BATCH_SIZES, name).toHaveProperty(name, value);
    }
  });

  it('keeps the operation batch sizes the registry entries read', () => {
    expect(BATCH_SIZES['manager']).toBe(200);
    expect(BATCH_SIZES['auto-exec']).toBe(400);
    expect(BATCH_SIZES['deferred-dispatch']).toBe(25);
  });

  it('derives the tenant dispatch ceiling from the dispatch window, and the triage share from that ceiling', () => {
    expect(BATCH_SIZES.MAX_TENANT_DISPATCHES_PER_TICK).toBe(TENANT_DISPATCHES_PER_WINDOW);
    expect(BATCH_SIZES.MAX_TRIAGE_DISPATCHES_PER_RUN).toBe(Math.max(3, Math.ceil(TENANT_DISPATCHES_PER_WINDOW * TRIAGE_PROJECT_DISPATCH_SHARE)));
  });

  it('regression: each module that other code imports by the old name exports the SAME number as the table (one number exists)', () => {
    expect(MAX_PROJECTS_PER_TICK).toBe(BATCH_SIZES['manager']);
    expect(MAX_CANDIDATES_PER_TICK).toBe(BATCH_SIZES['auto-exec']);
    expect(MAX_TENANT_DISPATCHES_PER_TICK).toBe(BATCH_SIZES.MAX_TENANT_DISPATCHES_PER_TICK);
    expect(MAX_TRIAGE_DISPATCHES_PER_RUN).toBe(BATCH_SIZES.MAX_TRIAGE_DISPATCHES_PER_RUN);
    expect(MAX_TRIAGE_PER_RUN).toBe(BATCH_SIZES.MAX_TRIAGE_PER_RUN);
    expect(MAX_HIRES_PER_PASS).toBe(BATCH_SIZES.MAX_HIRES_PER_PASS);
    expect(MAX_FINDINGS_PER_PASS).toBe(BATCH_SIZES.MAX_FINDINGS_PER_PASS);
    expect(MAX_ACTIVE_SITES_PER_RUN).toBe(BATCH_SIZES.MAX_ACTIVE_SITES_PER_RUN);
    expect(MAX_GRANTED_MERGES_PER_TICK).toBe(BATCH_SIZES.MAX_GRANTED_MERGES_PER_TICK);
    expect(MAX_TENANTS_PER_RUN).toBe(BATCH_SIZES.MAX_TENANTS_PER_RUN);
    expect(MAX_URL_RESOLUTIONS_PER_SWEEP).toBe(BATCH_SIZES.MAX_URL_RESOLUTIONS_PER_SWEEP);
  });
});
