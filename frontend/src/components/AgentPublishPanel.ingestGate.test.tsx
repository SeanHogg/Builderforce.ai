/**
 * Grounding a published agent in ingested knowledge is a Developer write on the server
 * (requireRole(DEVELOPER) on POST /api/ide/agents/:id/ingest). The Ingest button reads the ONE
 * web gate (`useDeveloperGate`): disabled for a viewer with `common.requiresDeveloperRole` as
 * its title — never hidden — and enabled for a developer.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const perm = vi.hoisted(() => ({ role: 'viewer' as string | undefined }));
const api = vi.hoisted(() => ({
  publishAgent: vi.fn(async () => ({ id: 'agent-1' })),
  validateAgent: vi.fn(async () => ({ ok: true, inference_mode: 'base', latency_ms: 12, sample: 'Hello' })),
  ingestAgentKnowledge: vi.fn(async () => ({ chunks: 3 })),
}));

vi.mock('next-intl', () => {
  const translators: Record<string, ((key: string) => string) & { has: () => boolean }> = {};
  const make = (namespace: string) => Object.assign((key: string) => `${namespace}.${key}`, { has: () => false });
  return { useTranslations: (namespace: string) => translators[namespace] ??= make(namespace) };
});
vi.mock('@/lib/rbac', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/rbac')>();
  return {
    ...real,
    usePermission: (cap: keyof typeof real.CAPABILITIES) => ({
      allowed: real.hasMinRole(perm.role, real.CAPABILITIES[cap]), role: perm.role, required: real.CAPABILITIES[cap],
    }),
  };
});
vi.mock('@/lib/api', () => api);
vi.mock('@/components/ModelApiSamples', () => ({ default: () => null }));
vi.mock('@/lib/mamba-engine', () => ({ MambaEngine: class {} }));

const { AgentPublishPanel } = await import('./AgentPublishPanel');

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

/** Fill the profile, validate and publish, so the ingest section renders. */
async function publish() {
  render(<AgentPublishPanel projectId={4} completedJobs={[]} />);
  fireEvent.change(screen.getByPlaceholderText('agentPublish.namePlaceholder'), { target: { value: 'Reviewer' } });
  fireEvent.change(screen.getByPlaceholderText('agentPublish.titlePlaceholder'), { target: { value: 'QA' } });
  fireEvent.change(screen.getByPlaceholderText('agentPublish.bioPlaceholder'), { target: { value: 'Reviews code.' } });
  fireEvent.click(button('agentPublish.tabPublish'));
  fireEvent.click(button('agentPublish.validateBtn'));
  await waitFor(() => expect(button('agentPublish.publishBtn').disabled).toBe(false));
  fireEvent.click(button('agentPublish.publishBtn'));
  const knowledge = await screen.findByLabelText('agentPublish.knowledgeTitle');
  fireEvent.change(knowledge, { target: { value: 'Our refund window is 30 days.' } });
}

beforeEach(() => {
  api.ingestAgentKnowledge.mockClear();
  perm.role = 'viewer';
});

describe('AgentPublishPanel ingest gate', () => {
  it('regression: a viewer sees Ingest disabled with the role hint, and nothing is ingested', async () => {
    await publish();
    const ingest = button('agentPublish.knowledgeBtn');
    expect(ingest.disabled).toBe(true);
    expect(ingest.title).toBe('common.requiresDeveloperRole');
    fireEvent.click(ingest);
    expect(api.ingestAgentKnowledge).not.toHaveBeenCalled();
  });

  it('regression: a developer sees Ingest enabled and can ingest', async () => {
    perm.role = 'developer';
    await publish();
    const ingest = button('agentPublish.knowledgeBtn');
    expect(ingest.disabled).toBe(false);
    expect(ingest.title).toBe('');
    fireEvent.click(ingest);
    await waitFor(() => expect(api.ingestAgentKnowledge).toHaveBeenCalledWith('agent-1', { text: 'Our refund window is 30 days.' }));
  });
});
