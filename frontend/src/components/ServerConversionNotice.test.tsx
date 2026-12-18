import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SERVER_AGENT_REFUSAL_REASONS, SERVER_NEEDS_AGENT_REASONS, SERVER_UNSUPPORTED_REASONS } from '@builderforce/creation-canvas-contract';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { serverConversionApi, type ServerConversionView } from '@/lib/serverConversionApi';
import { ApiRequestError } from '@/lib/apiClient';

// The gate itself is RoleGate's own concern; here it only has to be the one wrapping the writes.
vi.mock('@/components/RoleGate', () => ({
  RoleGate: ({ capability, children }: { capability: string; children: ReactNode }) => <div data-testid={`gate-${capability}`}>{children}</div>,
}));

import { AGENT_POLL_MS, ServerConversionNotice } from './ServerConversionNotice';

/**
 * HOST-G015: a hand-written server is never hosted; its routes are converted into
 * handlers at publish. The notice shows what was detected and keeps every route
 * that is NOT running on the hosted site listed, with its reason, until it is.
 */

const TODOS_DOC = { route: '/todos', method: 'GET', steps: [{ kind: 'data', id: 'rows', collection: 'srv-todos' }] };

const view = (over: Partial<ServerConversionView> = {}): ServerConversionView => ({
  detected: true,
  plan: {
    inventory: { entry: 'server/index.ts', framework: 'express', blockers: [{ kind: 'websocket', file: 'server/index.ts', line: 2, detail: 'ws' }] },
    planHash: 'plan-1',
    routes: [
      { method: 'GET', path: '/api/health', file: 'server/index.ts', line: 4, bodyHash: 'h', snippet: '', outcome: { status: 'rule', handlerName: 'srv-get-health-1', document: {} } },
      { method: 'GET', path: '/api/report', file: 'server/index.ts', line: 9, bodyHash: 'b', snippet: '', outcome: { status: 'needsAgent', reason: 'control-flow', handlerName: 'srv-get-report-2' } },
      { method: 'GET', path: '/api/live', file: 'server/index.ts', line: 12, bodyHash: 'c', snippet: '', outcome: { status: 'unsupported', reason: 'websocket' } },
    ],
  },
  planHash: 'plan-1',
  live: {},
  ruleApprovals: {},
  ruleApprovalReasons: {},
  proposals: [],
  rejectedProposals: [],
  conflicts: [],
  orphans: [],
  ...over,
});

const applied = (over: Record<string, unknown> = {}) => ({
  ok: true as const, written: ['srv-get-health-1'], removed: [], flaggedStale: [], unchanged: [], awaitingApproval: [], conflicts: [], rejected: [], ...over,
});

beforeEach(() => {
  vi.spyOn(serverConversionApi, 'view').mockResolvedValue(view());
  vi.spyOn(serverConversionApi, 'apply').mockResolvedValue(applied());
  vi.spyOn(serverConversionApi, 'convertWithAgent').mockResolvedValue({ ok: true, taskId: 1, executionId: 2, refusal: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ServerConversionNotice', () => {
  it('regression: renders nothing when no server is detected and nothing is left over', async () => {
    vi.mocked(serverConversionApi.view).mockResolvedValue(view({ detected: false, plan: null, planHash: 'no-server' }));
    const { container } = render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    await waitFor(() => expect(serverConversionApi.view).toHaveBeenCalledWith(7));
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the detected server and the counts', async () => {
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    expect(await screen.findByText(/ide\.publish\.server\.entry server\/index\.ts/)).toBeInTheDocument();
    expect(screen.getByText('ide.publish.server.countAuto 1')).toBeInTheDocument();
    expect(screen.getByText('ide.publish.server.countAgent 1')).toBeInTheDocument();
    expect(screen.getByText('ide.publish.server.countBlocked 1')).toBeInTheDocument();
  });

  it('regression: lists unconvertible routes with their reasons, and keeps them listed after Apply & publish', async () => {
    const onPublish = vi.fn();
    render(<ServerConversionNotice projectId={7} onPublish={onPublish} />);
    const list = await screen.findByTestId('server-not-running');
    expect(list).toHaveTextContent('GET /api/report');
    expect(list).toHaveTextContent('ide.publish.server.reason.control-flow');
    expect(list).toHaveTextContent('GET /api/live');
    expect(list).toHaveTextContent('ide.publish.server.reason.websocket');

    fireEvent.click(screen.getByRole('button', { name: 'ide.publish.server.applyAndPublish' }));
    await waitFor(() => expect(onPublish).toHaveBeenCalledTimes(1));
    expect(serverConversionApi.apply).toHaveBeenCalledWith(7, 'plan-1', []);
    // Persistent: the routes that still cannot run are still listed after the publish.
    expect(screen.getByTestId('server-not-running')).toHaveTextContent('GET /api/live');
    expect(screen.getByTestId('server-not-running')).toHaveTextContent('GET /api/report');
  });

  it('drops a route from the not-running list once its agent handler is live', async () => {
    vi.mocked(serverConversionApi.view).mockResolvedValue(view({ live: { 'srv-get-report-2': { by: 'agent', stale: false } } }));
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    const list = await screen.findByTestId('server-not-running');
    expect(list).not.toHaveTextContent('GET /api/report');
    expect(screen.queryByRole('button', { name: 'ide.publish.server.convertWithAgent' })).toBeNull();
  });

  it('regression: approves a proposal with the hash of the document shown', async () => {
    vi.mocked(serverConversionApi.view).mockResolvedValue(view({
      proposals: [{ name: 'srv-get-report-2', method: 'GET', path: '/api/report', snippet: "app.get('/api/report', …)", document: { route: '/report' }, hash: 'doc-hash-1' }],
    }));
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'ide.publish.server.approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'ide.publish.server.applyAndPublish' }));
    await waitFor(() => expect(serverConversionApi.apply).toHaveBeenCalledWith(7, 'plan-1', [{ name: 'srv-get-report-2', hash: 'doc-hash-1' }]));
  });

  it('regression: a converted route that reads data shows its handler JSON and goes live only with approval (H1)', async () => {
    const base = view();
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, path: '/api/todos', snippet: "app.get('/api/todos', …)", outcome: { status: 'rule', handlerName: 'srv-get-todos-3', document: TODOS_DOC } };
    vi.mocked(serverConversionApi.view).mockResolvedValue({ ...base, ruleApprovals: { 'srv-get-todos-3': 'read-hash' } });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    expect(await screen.findByText('ide.publish.server.readsTitle')).toBeInTheDocument();
    expect(screen.getByText(/"collection": "srv-todos"/)).toBeInTheDocument();
    expect(screen.getByText(/ide\.publish\.server\.needsApproval/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'ide.publish.server.approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'ide.publish.server.applyAndPublish' }));
    await waitFor(() => expect(serverConversionApi.apply).toHaveBeenCalledWith(7, 'plan-1', [{ name: 'srv-get-todos-3', hash: 'read-hash' }]));
  });

  it('regression: a LIVE route regenerated by a newer classifier is listed for approval as an update, with its reason (M3)', async () => {
    const base = view();
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, path: '/api/todos', snippet: "app.get('/api/todos', …)", outcome: { status: 'rule', handlerName: 'srv-get-todos-3', document: TODOS_DOC } };
    vi.mocked(serverConversionApi.view).mockResolvedValue({
      ...base,
      live: { 'srv-get-todos-3': { by: 'rule', stale: false } },
      ruleApprovals: { 'srv-get-todos-3': 'read-hash-v2' },
      ruleApprovalReasons: { 'srv-get-todos-3': 'classifier' },
    });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    expect(await screen.findByTestId('server-conversion-update')).toHaveTextContent('ide.publish.server.approvalUpdate.classifier');
    fireEvent.click(screen.getByRole('checkbox', { name: 'ide.publish.server.approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'ide.publish.server.applyAndPublish' }));
    await waitFor(() => expect(serverConversionApi.apply).toHaveBeenCalledWith(7, 'plan-1', [{ name: 'srv-get-todos-3', hash: 'read-hash-v2' }]));
  });

  it('regression: a live route with nothing to re-approve is not listed for approval (M3)', async () => {
    const base = view();
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, outcome: { status: 'rule', handlerName: 'srv-get-todos-3', document: TODOS_DOC } };
    vi.mocked(serverConversionApi.view).mockResolvedValue({ ...base, live: { 'srv-get-todos-3': { by: 'rule', stale: false } } });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    await screen.findByText(/ide\.publish\.server\.entry/);
    expect(screen.queryByTestId('server-conversion-update')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'ide.publish.server.approve' })).toBeNull();
  });

  it('regression: every rule-converted route can show the handler JSON it becomes (H1)', async () => {
    const base = view();
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, outcome: { status: 'rule', handlerName: 'srv-get-health-1', document: { route: '/health', respond: { kind: 'json' } } } };
    vi.mocked(serverConversionApi.view).mockResolvedValue(base);
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    expect(await screen.findByText('ide.publish.server.showHandler')).toBeInTheDocument();
    expect(screen.getByText(/"route": "\/health"/)).toBeInTheDocument();
  });

  it('regression: the success message reports routes left as they are and routes awaiting approval', async () => {
    vi.mocked(serverConversionApi.apply).mockResolvedValue(applied({
      conflicts: [{ name: 'srv-get-health-1', reason: 'edited by a person' }], awaitingApproval: ['srv-get-todos-3'],
    }));
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ide.publish.server.applyAndPublish' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('ide.publish.server.appliedConflicts');
    expect(status).toHaveTextContent('srv-get-health-1');
    expect(status).toHaveTextContent('ide.publish.server.appliedAwaiting');
  });

  it('regression: Apply and Convert with agent sit behind the DEVELOPER capability gate', async () => {
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    await screen.findByTestId('server-conversion-notice');
    const gates = screen.getAllByTestId('gate-backend.convertServer');
    expect(gates.some((g) => within(g).queryByRole('button', { name: 'ide.publish.server.applyAndPublish' }))).toBe(true);
    expect(gates.some((g) => within(g).queryByRole('button', { name: 'ide.publish.server.convertWithAgent' }))).toBe(true);
  });

  it('regression: re-reads the plan while the agent works, so its proposals appear without a reload', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ide.publish.server.convertWithAgent' }));
    expect(await screen.findByRole('status')).toHaveTextContent('ide.publish.server.agentStarted');
    const before = vi.mocked(serverConversionApi.view).mock.calls.length;
    await act(async () => { vi.advanceTimersByTime(AGENT_POLL_MS); });
    await waitFor(() => expect(vi.mocked(serverConversionApi.view).mock.calls.length).toBeGreaterThan(before));
  });

  it('regression: a repo-backed refusal is shown translated, from the shared reason code', async () => {
    vi.mocked(serverConversionApi.convertWithAgent).mockRejectedValue(new ApiRequestError('linked repository', 409, 'repo-backed'));
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ide.publish.server.convertWithAgent' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ide.publish.server.reason.repo-backed');
  });

  it('regression: a connector route waits for approval like a read (needsApproval)', async () => {
    const base = view();
    const doc = { route: '/customer', method: 'GET', steps: [{ kind: 'connector', id: 'call', connector: 'stripe', action: 'get_customer' }] };
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, path: '/api/customer', outcome: { status: 'rule', handlerName: 'srv-get-customer-4', document: doc } };
    vi.mocked(serverConversionApi.view).mockResolvedValue({ ...base, ruleApprovals: { 'srv-get-customer-4': 'call-hash' } });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    expect(await screen.findByText(/ide\.publish\.server\.needsApproval/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'ide.publish.server.approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'ide.publish.server.applyAndPublish' }));
    await waitFor(() => expect(serverConversionApi.apply).toHaveBeenCalledWith(7, 'plan-1', [{ name: 'srv-get-customer-4', hash: 'call-hash' }]));
  });

  it('regression: a static route awaiting approval with NO guard found shows the public-once-live warning (round 7)', async () => {
    const base = view();
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, outcome: { status: 'rule', handlerName: 'srv-get-health-1', document: { route: '/health' } } };
    vi.mocked(serverConversionApi.view).mockResolvedValue({
      ...base, ruleApprovals: { 'srv-get-health-1': 'health-hash' }, ruleApprovalGuards: { 'srv-get-health-1': [] },
    });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    expect(await screen.findByTestId('server-conversion-unguarded')).toHaveTextContent('ide.publish.server.unguarded');
    expect(screen.queryByTestId('server-conversion-guards')).toBeNull();
    expect(screen.getByText(/ide\.publish\.server\.needsApproval/)).toBeInTheDocument();
  });

  it('regression: a route with guards found lists them instead of the warning (round 7)', async () => {
    const base = view();
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, outcome: { status: 'rule', handlerName: 'srv-get-health-1', document: { route: '/health' } } };
    vi.mocked(serverConversionApi.view).mockResolvedValue({
      ...base, ruleApprovals: { 'srv-get-health-1': 'health-hash' }, ruleApprovalGuards: { 'srv-get-health-1': ['requireAuth', 'rateLimit()'] },
    });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    expect(await screen.findByTestId('server-conversion-guards')).toHaveTextContent('ide.publish.server.guardedBy requireAuth, rateLimit()');
    expect(screen.queryByTestId('server-conversion-unguarded')).toBeNull();
  });

  it('an older API without ruleApprovalGuards claims nothing either way', async () => {
    const base = view();
    base.plan!.routes[0] = { ...base.plan!.routes[0]!, outcome: { status: 'rule', handlerName: 'srv-get-health-1', document: { route: '/health' } } };
    vi.mocked(serverConversionApi.view).mockResolvedValue({ ...base, ruleApprovals: { 'srv-get-health-1': 'health-hash' } });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    await screen.findByRole('checkbox', { name: 'ide.publish.server.approve' });
    expect(screen.queryByTestId('server-conversion-unguarded')).toBeNull();
    expect(screen.queryByTestId('server-conversion-guards')).toBeNull();
  });

  it('regression: an agent-run refusal is shown translated, never as the raw code (L11)', async () => {
    vi.mocked(serverConversionApi.convertWithAgent).mockResolvedValue({ ok: true, taskId: 1, executionId: null, refusal: 'already-running' });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ide.publish.server.convertWithAgent' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ide.publish.server.agentRefused ide.publish.server.reason.already-running');
  });

  it('regression: a dispatcher refusal shows the translated run-refused reason, never the dispatcher prose (L11)', async () => {
    vi.mocked(serverConversionApi.convertWithAgent).mockResolvedValue({
      ok: true, taskId: 1, executionId: null, refusal: 'run-refused', refusalDetail: 'No run: the workspace has used its container minutes.',
    });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ide.publish.server.convertWithAgent' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('ide.publish.server.agentRefused ide.publish.server.reason.run-refused');
    expect(alert).not.toHaveTextContent('container minutes');
  });

  it('regression: an unknown refusal code falls back to the generic translated reason (L11)', async () => {
    vi.mocked(serverConversionApi.convertWithAgent).mockResolvedValue({ ok: true, taskId: 1, executionId: null, refusal: 'some-future-code' });
    render(<ServerConversionNotice projectId={7} onPublish={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ide.publish.server.convertWithAgent' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('ide.publish.server.agentRefused ide.publish.server.reason.unknown');
    expect(alert).not.toHaveTextContent('some-future-code');
  });

  it('regression: with the server gone, offers to remove the handlers conversion made — without publishing', async () => {
    vi.mocked(serverConversionApi.view).mockResolvedValue(view({ detected: false, plan: null, planHash: 'no-server', orphans: ['srv-get-health-1'] }));
    const onPublish = vi.fn();
    render(<ServerConversionNotice projectId={7} onPublish={onPublish} />);
    expect(await screen.findByTestId('server-orphans')).toHaveTextContent('srv-get-health-1');
    fireEvent.click(screen.getByRole('button', { name: 'ide.publish.server.removeOrphans' }));
    await waitFor(() => expect(serverConversionApi.apply).toHaveBeenCalledWith(7, 'no-server', []));
    expect(onPublish).not.toHaveBeenCalled();
  });
});

describe('publish.server copy', () => {
  const CATALOGS = { en, de, es, fr, zh } as Record<string, unknown>;
  const lookup = (catalog: unknown, key: string): unknown =>
    key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), catalog);
  const leafKeys = (node: unknown, prefix = ''): string[] =>
    node && typeof node === 'object'
      ? Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => leafKeys(v, prefix ? `${prefix}.${k}` : k))
      : [prefix];

  it('regression: all five catalogs carry every publish.server.* key', () => {
    const english = leafKeys(lookup(en, 'ide.publish.server')).sort();
    expect(english.length).toBeGreaterThan(30);
    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      expect(leafKeys(lookup(catalog, 'ide.publish.server')).sort(), locale).toEqual(english);
      for (const key of english) {
        const text = lookup(catalog, `ide.publish.server.${key}`);
        expect(typeof text === 'string' && text.trim().length > 0, `${locale}:${key}`).toBe(true);
      }
    }
  });

  it('regression: has copy for every reason code in the shared contract, plus the fallback', () => {
    for (const reason of [...SERVER_NEEDS_AGENT_REASONS, ...SERVER_UNSUPPORTED_REASONS, ...SERVER_AGENT_REFUSAL_REASONS, 'unknown']) {
      expect(typeof lookup(en, `ide.publish.server.reason.${reason}`), reason).toBe('string');
    }
  });
});
