/**
 * MEM-08 acceptance — failure and incident learning.
 *
 *   - A resolved incident creates ONE redacted learning linked to its incident and its
 *     approved remediation; replayed or unresolved incidents create no new learning.
 *   - A permitted follow-up search (the governed memory recall) returns the learning with
 *     its provenance; redaction excludes credentials and tenant-private data.
 *
 * Drives the real `queueIncidentLearning` over an in-memory review queue. The approval half
 * is the learning pipeline's (`reviewLearningCandidate` + `transferLearningCandidate`, whose
 * approved-only gate `evermindLearningPipeline.test.ts` pins against its tables); here it is
 * restated as {@link approveAndPublish}: an approved candidate's statement is written under
 * its key into project facts, which is where recall reads it.
 */
import { describe, expect, it, vi } from 'vitest';
import { inMemoryProjectFacts } from '../../test/inMemoryProjectFacts';
import { queueIncidentLearning, type IncidentLearningDeps, type IncidentLearningInput } from './incidentLearning';
import { redactPrivateData } from '../../infrastructure/security/redactPrivateData';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
import { reportCaughtError } from '../observability/caughtErrorReporter';

const TENANT = 3;
const OTHER_TENANT = 7;
const PROJECT = 42;
const ANCHOR = 5;
const INCIDENT = '0f9b6a52-3c1e-4c55-9d1f-2a8f7c3b1e01';

interface Candidate { id: number; tenantId: number; projectId: number; factKey: string; statement: string; status: 'pending' | 'approved' | 'rejected' }

function world(anchor: () => Promise<number | null> = async () => ANCHOR) {
  const candidates: Candidate[] = [];
  const facts = inMemoryProjectFacts();
  const deps: IncidentLearningDeps = {
    anchorProject: anchor,
    // The production replay check (`learningQueueFor`): a candidate under the key, else its published fact.
    queueFor: (tenantId, projectId) => ({
      find: async (factKey) => candidates.find((c) => c.tenantId === tenantId && c.projectId === projectId && c.factKey === factKey)
        ?? (facts.has(tenantId, projectId, factKey) ? { id: null, status: 'published' } : null),
      enqueue: async ({ statement, factKey }) => {
        const id = candidates.length + 1;
        candidates.push({ id, tenantId, projectId, factKey, statement, status: 'pending' });
        return { candidateId: id, duplicate: false };
      },
    }),
  };
  /** The pipeline's review + transfer: only an APPROVED candidate reaches project facts. */
  const approveAndPublish = (id: number, verdict: 'approved' | 'rejected' = 'approved') => {
    const c = candidates.find((row) => row.id === id)!;
    if (c.status === 'pending') c.status = verdict;
    if (c.status === 'approved') facts.write(c.tenantId, c.projectId, { key: c.factKey, content: c.statement, source: 'evermind-pipeline' });
  };
  return { candidates, facts, deps, approveAndPublish };
}

function closed(over: Partial<IncidentLearningInput> = {}): IncidentLearningInput {
  return {
    incidentId: INCIDENT,
    projectId: PROJECT,
    status: 'resolved',
    title: 'Checkout payments failing',
    severity: 'sev2',
    affectedSystem: 'payments-api',
    rootCause: 'A config push removed the payments connection pool limit',
    whatWentWrong: 'The pool exhausted the database connections within minutes',
    resolution: 'Restored the pool limit and added a config schema check to the deploy pipeline',
    remediationTaskIds: [12, 13],
    postmortemUrl: '/knowledge/documents/rca-77',
    ...over,
  };
}

describe('MEM-08 a resolved incident', () => {
  it('queues ONE candidate and publishes ONE learning, linked to its incident and approved remediation, only once approved', async () => {
    const { candidates, facts, deps, approveAndPublish } = world();
    const queued = await queueIncidentLearning(deps, TENANT, closed());

    expect(queued).toEqual({ queued: true, candidateId: 1, factKey: `incident-learning:${INCIDENT}`, projectId: PROJECT });
    expect(candidates).toHaveLength(1);
    expect(facts.all()).toHaveLength(0); // nothing is published before review

    approveAndPublish(1);
    expect(facts.all()).toHaveLength(1);
    const [fact] = facts.all();
    expect(fact!.key).toBe(`incident-learning:${INCIDENT}`);
    expect(fact!.content).toContain('Remediation: Restored the pool limit');
    expect(fact!.content).toContain('Remediation tasks: #12, #13.');
    expect(fact!.content).toContain(`[incident=${INCIDENT} rca=/knowledge/documents/rca-77 remediation=#12, #13]`);
  });

  it('regression: a replayed close queues nothing new, before and after approval, and a rejected one is not re-queued', async () => {
    const { candidates, facts, deps, approveAndPublish } = world();
    await queueIncidentLearning(deps, TENANT, closed());
    expect(await queueIncidentLearning(deps, TENANT, closed())).toEqual({ queued: false, reason: 'replay', candidateId: 1 });
    approveAndPublish(1);
    expect(await queueIncidentLearning(deps, TENANT, closed({ resolution: 'A different write-up of the same fix' }))).toMatchObject({ queued: false, reason: 'replay' });
    expect(candidates).toHaveLength(1);
    expect(facts.all()).toHaveLength(1);

    const other = world();
    await queueIncidentLearning(other.deps, TENANT, closed());
    other.approveAndPublish(1, 'rejected');
    expect(await queueIncidentLearning(other.deps, TENANT, closed())).toMatchObject({ queued: false, reason: 'replay' });
    expect(other.facts.all()).toHaveLength(0);
  });

  it('regression: an unresolved incident, or one resolved without a remediation, queues nothing', async () => {
    const { candidates, deps } = world();
    for (const status of ['open', 'acknowledged', 'mitigated']) {
      expect(await queueIncidentLearning(deps, TENANT, closed({ status }))).toEqual({ queued: false, reason: 'unresolved' });
    }
    expect(await queueIncidentLearning(deps, TENANT, closed({ resolution: '  ', remediationTaskIds: [] }))).toEqual({ queued: false, reason: 'no-remediation' });
    expect(candidates).toHaveLength(0);
  });

  it('a project-less incident goes to the anchor project and says it is workspace-wide; no anchor queues nothing, and a failed lookup is reported', async () => {
    const { candidates, deps } = world();
    expect(await queueIncidentLearning(deps, TENANT, closed({ projectId: null }))).toMatchObject({ queued: true, projectId: ANCHOR });
    expect(candidates[0]!.statement).toContain('Workspace-wide incident');

    const none = world(async () => null);
    expect(await queueIncidentLearning(none.deps, TENANT, closed({ projectId: null }))).toEqual({ queued: false, reason: 'no-project' });

    const failing = world(async () => { throw new Error('projects unreachable'); });
    expect(await queueIncidentLearning(failing.deps, TENANT, closed({ projectId: null }))).toEqual({ queued: false, reason: 'no-project' });
    expect(vi.mocked(reportCaughtError)).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'anchorProject' }));
  });
});

describe('MEM-08 redaction', () => {
  const token = `ghp_${'Zx9Yw8Vu7T'.repeat(4)}`;
  const leaky = closed({
    rootCause: `Deploy used password=Hunter2Secret! and token ${token} against https://db.internal.acme.example/admin?sig=abc`,
    whatWentWrong: 'On-call jane.doe@acme.example was paged at +1 415-555-0134 from host 10.20.30.40; ticket FD-99812 stayed open',
    privateTerms: ['FD-99812', 'https://acme.freshdesk.com/a/tickets/99812'],
  });

  it('the published learning holds no credential and no tenant-private data', async () => {
    const { candidates, facts, deps, approveAndPublish } = world();
    await queueIncidentLearning(deps, TENANT, leaky);
    approveAndPublish(candidates[0]!.id);
    const content = facts.all()[0]!.content;
    for (const leaked of ['Hunter2Secret!', token, 'db.internal.acme.example', 'jane.doe@acme.example', '415-555-0134', '10.20.30.40', 'FD-99812']) {
      expect(content).not.toContain(leaked);
    }
    expect(content).toContain('<email>');
    expect(content).toContain('<ip>');
    expect(content).toContain('<private>');
  });

  it('the shared redactor scrubs URLs, phones, IPs and private terms but keeps ordinary prose and ticket numbers', () => {
    expect(redactPrivateData('see http://10.0.0.1:8080/x and call (415) 555-0134', [])).toBe('see <url> and call <phone>');
    expect(redactPrivateData('Remediation tasks #12 and version 3.2 shipped', ['ab'])).toBe('Remediation tasks #12 and version 3.2 shipped');
  });

  it('regression: a bare internal hostname, an unseparated E.164 number and a compressed IPv6 address never reach the learning', async () => {
    const { candidates, deps } = world();
    await queueIncidentLearning(deps, TENANT, closed({
      rootCause: 'The pool on db-prod-3.acme.internal was exhausted after v3.2 shipped',
      whatWentWrong: 'On-call +14155550134 was paged from fe80::1 and 2001:db8::5',
    }));
    const statement = candidates[0]!.statement;
    for (const leaked of ['db-prod-3.acme.internal', '+14155550134', 'fe80::1', '2001:db8::5']) expect(statement).not.toContain(leaked);
    expect(statement).toContain('<host> was exhausted after v3.2 shipped');
  });
});

describe('MEM-08 replay after the run sweep', () => {
  it('regression: a published lesson whose candidate is gone still counts as queued — the published fact is the replay key', async () => {
    const { candidates, facts, deps } = world();
    facts.write(TENANT, PROJECT, { key: `incident-learning:${INCIDENT}`, content: 'published long ago', source: 'evermind-pipeline' });
    expect(await queueIncidentLearning(deps, TENANT, closed())).toEqual({ queued: false, reason: 'replay', candidateId: null });
    expect(candidates).toHaveLength(0);
  });

  it('regression: a concurrent close that loses the unique-index race is a replay, not a second candidate', async () => {
    const { deps } = world();
    const racing: IncidentLearningDeps = {
      ...deps,
      queueFor: (tenantId, projectId) => ({ ...deps.queueFor(tenantId, projectId), enqueue: async () => ({ candidateId: null, duplicate: true }) }),
    };
    expect(await queueIncidentLearning(racing, TENANT, closed())).toEqual({ queued: false, reason: 'replay', candidateId: null });
  });
});

describe('MEM-08 recall of the learning', () => {
  it('a permitted search returns the learning with its provenance; another tenant gets nothing', async () => {
    const { facts, deps, approveAndPublish } = world();
    await queueIncidentLearning(deps, TENANT, closed());
    approveAndPublish(1);

    const mine = await facts.recall({ tenantId: TENANT, projectId: PROJECT }, 'payments pool exhausted');
    const entries = mine.ok ? mine.entries ?? [] : [];
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ key: `incident-learning:${INCIDENT}`, scope: 'project' });
    expect(entries[0]!.content).toContain(`[incident=${INCIDENT} rca=/knowledge/documents/rca-77`);

    const theirs = await facts.recall({ tenantId: OTHER_TENANT, projectId: PROJECT }, 'payments pool exhausted');
    expect(theirs).toEqual({ ok: true, query: 'payments pool exhausted', entries: [] });
  });
});
