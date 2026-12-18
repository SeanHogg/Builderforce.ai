import { describe, it, expect, vi, beforeEach } from 'vitest';

// Stub the application services so we assert dispatch + tenant-scoping without a DB.
const projectSvc = vi.hoisted(() => ({
  listProjects: vi.fn(),
  getProject: vi.fn(),
  createProjectWithGeneratedKey: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  buildUniqueKey: vi.fn(async (tid: number, name: string) => `${tid}-${name.toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`),
}));
const taskSvc = vi.hoisted(() => ({
  listTasks: vi.fn(),
  getTask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  moveTask: vi.fn(),
  archiveMany: vi.fn(),
}));

// Constructable mocks: a `function` returning an object yields it from `new`.
const codingTarget = vi.hoisted(() => ({
  afterBrainProjectCreate: vi.fn(async () => ({ kind: 'workspace' })),
  ensureProjectCodingTarget: vi.fn(async () => ({ kind: 'workspace' })),
}));

// The chat-ticket link use case — faked so a create's same-call chat link is observable without a DB.
const chatLink = vi.hoisted(() => ({ linkTicket: vi.fn(async (..._a: unknown[]) => ({ linkId: 1 }) as unknown) }));
vi.mock('../brain/chatTicketLinking', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../brain/chatTicketLinking')>()),
  linkTicket: chatLink.linkTicket,
}));

vi.mock('../project/ProjectService', () => ({ ProjectService: function () { return projectSvc; } }));
vi.mock('../task/TaskService', () => ({ TaskService: function () { return taskSvc; } }));
vi.mock('../../infrastructure/repositories/ProjectRepository', () => ({ ProjectRepository: function () { /* stub */ } }));
// The SQL-filtered list + bulk archive read/write through the repository (taskBulkToolCatalog.ts).
const taskRepo = vi.hoisted(() => ({ findPage: vi.fn(), findIndexRows: vi.fn(), findTypesByIds: vi.fn(), countMatching: vi.fn() }));
vi.mock('../../infrastructure/repositories/TaskRepository', () => ({ TaskRepository: function () { return taskRepo; } }));
vi.mock('../project/ensureProjectCodingTarget', () => ({
  afterBrainProjectCreate: codingTarget.afterBrainProjectCreate,
  ensureProjectCodingTarget: codingTarget.ensureProjectCodingTarget,
}));

import {
  listBuiltinTools, callBuiltinTool, BUILTIN_EXTENSION_ID,
  CLOUD_AGENT_PLATFORM_TOOLS, cloudAgentPlatformToolSchemas, resolveCloudAgentPlatformTool,
  CHAT_SCOPED_AGENT_TOOLS, resolveReplayAuth, builtinToolMutates,
} from './builtinMcpService';
import { TenantRole } from '../../domain/shared/types';
import { agentRegistrations, ideAgents } from '../../infrastructure/database/schema';
import { taskInScope, type TaskListScope } from '@builderforce/agent-loop';

const db = {} as never;
const TENANT = 7;

beforeEach(() => vi.clearAllMocks());

describe('route replay authentication', () => {
  it('mints a machine token for a cloud agent instead of forwarding its launching user session', () => {
    expect(resolveReplayAuth({ authToken: 'expired.user.jwt', agentRef: 'agent-ada' })).toEqual({
      kind: 'machine',
      subject: 'agentHost:mcp',
    });
    // An agent run's `userId` is its own ref — never a person to act as.
    expect(resolveReplayAuth({ authToken: 'bfk_secret', agentRef: 'agent-ada', userId: 'agent-ada' })).toEqual({
      kind: 'machine',
      subject: 'agentHost:mcp',
    });
  });

  it('mints a machine token for gateway-key and server-side callers nobody can be named for', () => {
    expect(resolveReplayAuth({ authToken: 'bfk_secret' })).toEqual({ kind: 'machine', subject: 'agentHost:mcp' });
    expect(resolveReplayAuth({})).toEqual({ kind: 'machine', subject: 'agentHost:mcp' });
    // A machine-shaped id is not a person either.
    expect(resolveReplayAuth({ authToken: 'bfk_secret', userId: 'agentHost:5' })).toEqual({ kind: 'machine', subject: 'agentHost:mcp' });
  });

  // The VS Code editor calls with its `bfk_*` key; the gateway resolved that key to the
  // member who minted it. The replay runs AS that member — otherwise a workspace owner
  // directing the agent was told `manager role required` by their own workspace.
  it('acts as the person a gateway key resolved to', () => {
    expect(resolveReplayAuth({ authToken: 'bfk_secret', userId: 'user-owner' })).toEqual({ kind: 'user', subject: 'user-owner' });
  });

  it('preserves a real human bearer so revocation and user permissions still apply', () => {
    expect(resolveReplayAuth({ authToken: 'header.payload.signature' })).toEqual({
      kind: 'forward',
      forwardToken: 'header.payload.signature',
      subject: 'agentHost:mcp',
    });
  });
});

describe('cloud-agent curated platform tool subset', () => {
  const allToolIds = new Set(listBuiltinTools().map((t) => t.tool));

  it('every curated tool exists in the CATALOG (no typos / stale ids)', () => {
    for (const tool of CLOUD_AGENT_PLATFORM_TOOLS) {
      expect(allToolIds.has(tool), `curated tool '${tool}' not in CATALOG`).toBe(true);
    }
  });

  it('exposes manifest discovery, validation and preview management on ordinary and chat-originated runs', () => {
    for (const chat of [undefined, 7]) {
      const schemas = cloudAgentPlatformToolSchemas(chat);
      const tools = schemas.map(s => resolveCloudAgentPlatformTool(s.function.name, chat));
      expect(tools).toEqual(expect.arrayContaining([
        'app_manifest.schema', 'app_manifest.validate', 'runtime.preview_status',
        'runtime.preview_url', 'runtime.preview_logs', 'runtime.preview_restart', 'runtime.run_verify',
      ]));
    }
  });

  it('lets a run declare the agents (one, or a whole team) that the workforce it launches runs', () => {
    expect(CLOUD_AGENT_PLATFORM_TOOLS).toEqual(expect.arrayContaining([
      'app_manifest.add_agent', 'app_manifest.add_agent_team', 'runtime.workforce_launch',
    ]));
    for (const tool of ['app_manifest.add_agent', 'app_manifest.add_agent_team']) {
      expect(allToolIds.has(tool)).toBe(true);
      expect(builtinToolMutates(tool)).toBe(true);
    }
  });

  it('grants NO admin/destructive tools to an unattended agent', () => {
    const forbiddenPrefixes = ['api_keys.', 'security.', 'provider_keys.', 'migrations.', 'agent_hosts.', 'board_connections.', 'cron.', 'integrations.'];
    // The ONE safe exception under `security.`: the Security agent files its SOC 2
    // findings via this tool mid-run. security.configure_access / security.get_access
    // stay forbidden (deciding who can SEE security tickets is an admin action).
    const allowedUnderForbidden = new Set(['security.record_finding']);
    const forbiddenExact = ['executions.submit', 'executions.cancel', 'executions.post_message'];
    for (const tool of CLOUD_AGENT_PLATFORM_TOOLS) {
      if (allowedUnderForbidden.has(tool)) continue;
      expect(forbiddenPrefixes.some((p) => tool.startsWith(p)), `curated tool '${tool}' is admin-surface`).toBe(false);
      expect(forbiddenExact.includes(tool), `curated tool '${tool}' is an execution control-plane mutation`).toBe(false);
      expect(tool.endsWith('.delete'), `curated tool '${tool}' is a delete`).toBe(false);
    }
  });

  it('advertises curated tools as builtin_* OpenAI function schemas', () => {
    const schemas = cloudAgentPlatformToolSchemas();
    expect(schemas.length).toBe(CLOUD_AGENT_PLATFORM_TOOLS.length);
    for (const s of schemas) {
      expect(s.type).toBe('function');
      expect(s.function.name).toMatch(/^builtin_/);
      expect(s.function.parameters.type).toBe('object');
    }
  });

  it('resolves advertised names back to the dotted id ONLY for the curated subset', () => {
    // Round-trips every curated tool…
    for (const s of cloudAgentPlatformToolSchemas()) {
      const resolved = resolveCloudAgentPlatformTool(s.function.name);
      expect(CLOUD_AGENT_PLATFORM_TOOLS.includes(resolved!)).toBe(true);
    }
    // …and refuses an off-list platform tool even if the model names it.
    expect(resolveCloudAgentPlatformTool('builtin_api_keys_create')).toBeUndefined();
    expect(resolveCloudAgentPlatformTool('builtin_tasks_delete')).toBeUndefined();
    expect(resolveCloudAgentPlatformTool('not_a_tool')).toBeUndefined();
  });

  it('regression: knowledge.search was renamed docs.search, and the old advertised name still resolves to it (CIX-G017)', () => {
    expect(listBuiltinTools().some((t) => t.tool === 'knowledge.search')).toBe(false);
    expect(CLOUD_AGENT_PLATFORM_TOOLS).toContain('docs.search');
    expect(resolveCloudAgentPlatformTool('builtin_docs_search')).toBe('docs.search');
    expect(resolveCloudAgentPlatformTool('builtin_knowledge_search')).toBe('docs.search');
  });

  it('exposes the Brain write-back tool only when the runtime has an originating chat', () => {
    expect(cloudAgentPlatformToolSchemas().some((s) => s.function.name === 'builtin_chats_post_to_brain')).toBe(false);
    expect(resolveCloudAgentPlatformTool('builtin_chats_post_to_brain')).toBeUndefined();

    const schema = cloudAgentPlatformToolSchemas(42).find((s) => s.function.name === 'builtin_chats_post_to_brain');
    expect(schema?.function.parameters.required).toEqual(['content']);
    expect(schema?.function.parameters.properties).not.toHaveProperty('chatId');
    expect(resolveCloudAgentPlatformTool('builtin_chats_post_to_brain', 42)).toBe('chats.post_to_brain');
  });

  it('lets a manager agent remove a specific bad manifest slot without granting broad task deletion', () => {
    expect(CLOUD_AGENT_PLATFORM_TOOLS).toContain('kanban.remove_participant');
    const schema = cloudAgentPlatformToolSchemas().find((entry) =>
      entry.function.name === 'builtin_kanban_remove_participant');
    expect(schema?.function.parameters.required).toEqual(['taskId', 'participantId']);
    expect(CLOUD_AGENT_PLATFORM_TOOLS).not.toContain('tasks.delete');
  });
});

describe('chat-scoped agent tool subset (@agent addressed-reply loop)', () => {
  const allToolIds = new Set(listBuiltinTools().map((t) => t.tool));

  it('every chat-scoped tool exists in the CATALOG (no typos / stale ids)', () => {
    for (const tool of CHAT_SCOPED_AGENT_TOOLS) {
      expect(allToolIds.has(tool), `chat-scoped tool '${tool}' not in CATALOG`).toBe(true);
    }
  });

  it('grants read + link but WITHHOLDS the escalation/destructive chat tools', () => {
    // An agent replying in a chat can see + tie/untie tickets, but must NOT start runs
    // (dispatch_agent = executions.submit-equivalent), pull in other agents (invite_agent),
    // or archive+merge conversations (consolidate).
    for (const tool of ['chats.list_tickets', 'chats.link_ticket', 'chats.unlink_ticket']) {
      expect(CHAT_SCOPED_AGENT_TOOLS.includes(tool), `expected '${tool}' granted`).toBe(true);
    }
    for (const tool of ['chats.dispatch_agent', 'chats.invite_agent', 'chats.consolidate']) {
      expect(CHAT_SCOPED_AGENT_TOOLS.includes(tool), `'${tool}' must stay off the chat-scoped subset`).toBe(false);
    }
  });

  it('is disjoint from the cloud subset (chat tools need a live chatId, absent in cloud runs)', () => {
    for (const tool of CHAT_SCOPED_AGENT_TOOLS) {
      expect(CLOUD_AGENT_PLATFORM_TOOLS.includes(tool), `'${tool}' should not be in the cloud subset`).toBe(false);
    }
  });
});

describe('listBuiltinTools', () => {
  const tools = listBuiltinTools();

  it('advertises the provider-neutral native creative contract', () => {
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    expect(byName.get('builtin_creative_capabilities')?.mutates).toBe(false);
    expect(byName.get('builtin_creative_compose')?.mutates).toBe(false);
    expect(byName.get('builtin_creative_compose')?.parameters).toMatchObject({ required: ['kind', 'title'] });
  });

  it('advertises the chat-invokable Compliance Audit Agent tools', () => {
    const requirements = tools.find((tool) => tool.tool === 'compliance.requirements');
    const run = tools.find((tool) => tool.tool === 'compliance.run_audit');
    expect(requirements?.mutates).toBe(false);
    expect(run?.mutates).toBe(true);
    expect(run?.parameters).toMatchObject({ required: ['projectId'] });
  });

  it('advertises the shared sales canvas CRM toolset', () => {
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    expect(byName.get('builtin_sales_workspace_get')?.mutates).toBe(false);
    for (const name of [
      'builtin_sales_contacts_create', 'builtin_sales_contacts_update',
      'builtin_sales_campaigns_create', 'builtin_sales_campaigns_update',
      'builtin_sales_goals_set', 'builtin_sales_coaching_note_add',
      'builtin_sales_revenue_plan_set',
    ]) expect(byName.get(name)?.mutates, `${name} should be an MCP mutation`).toBe(true);
    expect(byName.get('builtin_meetings_schedule')?.mutates).toBe(true);
  });

  it('advertises the manager switch tools as project-scoped mutations', () => {
    for (const id of ['manager.enable', 'manager.disable', 'manager.configure']) {
      const entry = tools.find((tool) => tool.tool === id);
      expect(entry?.mutates, `${id} should be an MCP mutation`).toBe(true);
      expect(entry?.parameters).toMatchObject({ required: ['projectId'] });
    }
  });

  it('advertises projects + tasks as gateway-safe, builtin-tagged tools', () => {
    expect(tools.length).toBeGreaterThanOrEqual(11);
    expect(tools.every((t) => t.extensionId === BUILTIN_EXTENSION_ID)).toBe(true);
    const names = tools.map((t) => t.name);
    expect(names).toContain('builtin_projects_list');
    expect(names).toContain('builtin_projects_create');
    expect(names).toContain('builtin_tasks_create');
    expect(names).toContain('builtin_tasks_move');
    // Additional domains wired server-side (read) [1296].
    expect(names).toContain('builtin_workflows_list');
    expect(names).toContain('builtin_specs_list');
    expect(names).toContain('builtin_specs_import');
    expect(names).toContain('builtin_prompts_list');
    expect(names).toContain('builtin_approvals_list');
    expect(names).toContain('builtin_agents_list');
    expect(names).toContain('builtin_registered_agents_list');
    expect(names).toContain('builtin_boards_list');
    expect(names).toContain('builtin_cron_list');
    expect(names).toContain('builtin_web_search');
    expect(names).toContain('builtin_web_open_page');
    expect(names).toContain('builtin_web_research_status');
    for (const t of tools) {
      expect(t.name).toMatch(/^builtin_[a-z0-9_]+$/); // flat, no dots
      expect(t.parameters).toMatchObject({ type: 'object' });
      expect(t.description).toBeTruthy();
    }
  });

  it('advertises the OKR / strategy tier (one source for web + VS Code)', () => {
    const names = tools.map((t) => t.name);
    for (const n of [
      'builtin_portfolios_list', 'builtin_portfolios_create',
      'builtin_initiatives_list', 'builtin_initiatives_create',
      'builtin_objectives_list', 'builtin_objectives_create', 'builtin_objectives_add_link',
      'builtin_key_results_create',
    ]) {
      expect(names).toContain(n);
    }
  });

  it('advertises the PMO structure + rollup tools (portfolio section is agent-operable)', () => {
    const names = tools.map((t) => t.name);
    for (const n of ['builtin_pmo_tree', 'builtin_pmo_rollup', 'builtin_pmo_link_project', 'builtin_pmo_add_dependency', 'builtin_pmo_remove_dependency']) {
      expect(names).toContain(n);
    }
    const byName = (n: string) => tools.find((t) => t.name === n)!;
    expect(byName('builtin_pmo_tree').mutates).toBe(false);
    expect(byName('builtin_pmo_rollup').mutates).toBe(false);
    expect(byName('builtin_pmo_link_project').mutates).toBe(true);
    // Reassigning an objective's owner clears the other axes → each owner field must accept null.
    const objUpdate = byName('builtin_objectives_update').parameters as { properties: Record<string, { type?: unknown }> };
    for (const f of ['portfolioId', 'initiativeId', 'projectId']) {
      expect(objUpdate.properties[f]?.type).toContain('null');
    }
  });

  it('advertises the mutates flag so any client can gate writes off one source', () => {
    const byName = (n: string) => tools.find((t) => t.name === n)!;
    expect(byName('builtin_objectives_create').mutates).toBe(true);
    expect(byName('builtin_key_results_create').mutates).toBe(true);
    expect(byName('builtin_objectives_list').mutates).toBe(false);
    expect(byName('builtin_projects_list').mutates).toBe(false);
  });

  it('advertises the attachment read/write tools (the write-back path for uploads)', () => {
    const names = tools.map((t) => t.name);
    expect(names).toContain('builtin_attachments_read');
    expect(names).toContain('builtin_attachments_write');
    const byName = (n: string) => tools.find((t) => t.name === n)!;
    expect(byName('builtin_attachments_read').mutates).toBe(false);
    expect(byName('builtin_attachments_write').mutates).toBe(true);
  });

  it('advertises the migration / integration flow (Brain-callable)', () => {
    const names = tools.map((t) => t.name);
    for (const n of [
      'builtin_integrations_providers', 'builtin_integrations_create_credential', 'builtin_integrations_test',
      'builtin_migrations_start', 'builtin_migrations_get', 'builtin_migrations_set_mappings',
      'builtin_migrations_stage', 'builtin_migrations_commit',
    ]) {
      expect(names).toContain(n);
    }
    const byName = (n: string) => tools.find((t) => t.name === n)!;
    expect(byName('builtin_integrations_providers').mutates).toBe(false);
    expect(byName('builtin_integrations_create_credential').mutates).toBe(true);
    expect(byName('builtin_migrations_commit').mutates).toBe(true);
    expect(byName('builtin_migrations_get').mutates).toBe(false);
  });

  it('has globally-unique advertised names', () => {
    const names = tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('callBuiltinTool', () => {
  it('composes a native creative manifest without an external provider', async () => {
    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'creative.compose', role: null, arguments: { kind: 'model3d', title: 'Gear housing', brief: 'Parametric enclosure', outputFormat: 'STL' } });
    expect(res).toMatchObject({ kind: 'model3d', capabilityId: 'creative.model3d', mediaKind: 'model3d', provider: 'native', title: 'Gear housing', outputFormat: 'STL', status: 'Draft' });
    expect(res).not.toHaveProperty('externalProvider');
  });

  it('rejects unsupported creative kinds and output formats', async () => {
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'creative.compose', role: null, arguments: { kind: 'unknown', title: 'Nope' } })).rejects.toThrow(/Unsupported creative kind/);
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'creative.compose', role: null, arguments: { kind: 'image', title: 'Poster', outputFormat: 'EXE' } })).rejects.toThrow(/Unsupported image output/);
  });

  it('dispatches a read to the service, tenant-scoped', async () => {
    projectSvc.listProjects.mockResolvedValue([{ toPlain: () => ({ id: 1, name: 'P' }) }]);
    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.list', role: null, arguments: {} });
    expect(projectSvc.listProjects).toHaveBeenCalledWith(TENANT);
    // projects.list returns a compact projection inside a paging envelope so the
    // Brain's context stays bounded (see LIST_DEFAULT_LIMIT / listEnvelope).
    expect(res).toEqual({ projects: [{ id: 1, name: 'P' }], total: 1, returned: 1, truncated: false });
  });

  it('creates in the caller tenant through the collision-safe key path', async () => {
    projectSvc.createProjectWithGeneratedKey.mockResolvedValue({ toPlain: () => ({ id: 2 }) });
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.create', role: TenantRole.DEVELOPER, arguments: { name: 'Acme App' } });
    expect(projectSvc.createProjectWithGeneratedKey).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT, name: 'Acme App' }),
    );
  });

  it('provisions an IDE workspace after Brain projects.create so a coder has a working tree', async () => {
    const project = { id: 2, toPlain: () => ({ id: 2 }) };
    projectSvc.createProjectWithGeneratedKey.mockResolvedValue(project);
    const env = { UPLOADS: {} } as never;
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.create', role: TenantRole.DEVELOPER, arguments: { name: 'Acme App' }, env });
    expect(codingTarget.afterBrainProjectCreate).toHaveBeenCalledWith(env, db, TENANT, project);
    expect(codingTarget.ensureProjectCodingTarget).not.toHaveBeenCalled();
  });

  it('still binds the IDE workspace when env is missing (no starter-file provision)', async () => {
    const project = { id: 2, toPlain: () => ({ id: 2 }) };
    projectSvc.createProjectWithGeneratedKey.mockResolvedValue(project);
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.create', role: TenantRole.DEVELOPER, arguments: { name: 'Acme App' } });
    expect(codingTarget.ensureProjectCodingTarget).toHaveBeenCalledWith(db, TENANT, project);
    expect(codingTarget.afterBrainProjectCreate).not.toHaveBeenCalled();
  });

  it('projects.create still returns the project if workspace provision fails', async () => {
    const project = { id: 2, toPlain: () => ({ id: 2 }) };
    projectSvc.createProjectWithGeneratedKey.mockResolvedValue(project);
    codingTarget.afterBrainProjectCreate.mockRejectedValueOnce(new Error('r2 down'));
    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.create', role: TenantRole.DEVELOPER, arguments: { name: 'Acme App' }, env: { UPLOADS: {} } as never });
    expect(res).toEqual({ id: 2 });
  });

  it('rejects create without a name', async () => {
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.create', role: TenantRole.DEVELOPER, arguments: {} })).rejects.toThrow(/name is required/);
  });

  it('passes tenant through to createTask', async () => {
    taskSvc.createTask.mockResolvedValue({ toPlain: () => ({ id: 5 }) });
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', role: TenantRole.DEVELOPER, arguments: { projectId: 3, title: 'Do it', assignedUserId: 'coordinator-1' } });
    expect(taskSvc.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 3, title: 'Do it' }), TENANT);
  });

  it('tasks.create links the created ticket to the host-stamped chat in the same call', async () => {
    taskSvc.listTasks.mockResolvedValue([]);
    taskSvc.createTask.mockResolvedValue({ toPlain: () => ({ id: 51, taskType: 'epic', projectId: 3 }) });
    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', role: TenantRole.DEVELOPER, userId: 'u1', arguments: { projectId: 3, title: 'Epic it', assignedUserId: 'coordinator-1', chatId: 42 } });
    expect(chatLink.linkTicket).toHaveBeenCalledWith(expect.anything(), TENANT, 42, 'u1', { kind: 'epic', ref: '51', linkType: 'created', createdBy: 'u1' });
    expect(res).toMatchObject({ id: 51, chatLink: { linked: true, chatId: 42, linkType: 'created' } });
    // Without a stamped chat nothing is linked and the result keeps its shape.
    chatLink.linkTicket.mockClear();
    expect(await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', role: TenantRole.DEVELOPER, arguments: { projectId: 3, title: 'Epic it', assignedUserId: 'coordinator-1' } })).not.toHaveProperty('chatLink');
    expect(chatLink.linkTicket).not.toHaveBeenCalled();
  });

  it('a cloud agent links into its HOST chat tenant-scoped; a chat named only in the arguments gets no exception', async () => {
    taskSvc.listTasks.mockResolvedValue([]);
    taskSvc.createTask.mockResolvedValue({ toPlain: () => ({ id: 52, projectId: 3 }) });
    const agent = { userId: 'agent-7', agentRef: 'agent-7', role: TenantRole.DEVELOPER };
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', ...agent, hostChatId: 42, arguments: { projectId: 3, title: 'T', assignedUserId: 'c-1', chatId: 42 } });
    expect(chatLink.linkTicket).toHaveBeenLastCalledWith(expect.anything(), TENANT, 42, null, expect.objectContaining({ createdBy: 'agent-7' }));
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', ...agent, arguments: { projectId: 3, title: 'T', assignedUserId: 'c-1', chatId: 42 } });
    expect(chatLink.linkTicket).toHaveBeenLastCalledWith(expect.anything(), TENANT, 42, 'agent-7', expect.anything());
  });

  it('chats.link_ticket accepts every TICKET_KIND (retro, poker included) and reaches a cloud agent\'s host chat', async () => {
    const entry = listBuiltinTools().find((t) => t.tool === 'chats.link_ticket')!;
    const kinds = ((entry.parameters as { properties: { kind: { enum: string[] } } }).properties.kind.enum);
    expect(kinds).toEqual(['portfolio', 'objective', 'initiative', 'roadmap', 'spec', 'epic', 'gap', 'task', 'retro', 'poker']);
    expect(entry.description).toContain('retro|poker');
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'chats.link_ticket', role: TenantRole.DEVELOPER, userId: 'agent-7', agentRef: 'agent-7', hostChatId: 42, arguments: { chatId: 42, kind: 'retro', ref: 'r-1' } });
    expect(chatLink.linkTicket).toHaveBeenLastCalledWith(expect.anything(), TENANT, 42, null, { kind: 'retro', ref: 'r-1', linkType: 'linked', createdBy: 'agent-7' });
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'chats.link_ticket', role: TenantRole.DEVELOPER, userId: 'u1', arguments: { chatId: 42, kind: 'poker', ref: 'p-1' } });
    expect(chatLink.linkTicket).toHaveBeenLastCalledWith(expect.anything(), TENANT, 42, 'u1', expect.objectContaining({ kind: 'poker' }));
  });

  it('refuses a workspace write to a canvas contributor or viewer before touching the service', async () => {
    // `tasks.create` writes through the service, never through the ticket route's
    // `task:write` gate — so a person seated by one shared canvas must be refused here.
    for (const role of [TenantRole.CONTRIBUTOR, TenantRole.VIEWER]) {
      await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', role, arguments: { projectId: 3, title: 'Nope', assignedUserId: 'coordinator-1' } }))
        .rejects.toThrow(/requires at least the 'developer' role/);
      await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.create', role, arguments: { name: 'Nope' } }))
        .rejects.toThrow(/requires at least the 'developer' role/);
    }
    expect(taskSvc.createTask).not.toHaveBeenCalled();
    expect(projectSvc.createProjectWithGeneratedKey).not.toHaveBeenCalled();
  });

  it('still lets a developer write, and a contributor read', async () => {
    taskSvc.createTask.mockResolvedValue({ toPlain: () => ({ id: 6 }) });
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', role: TenantRole.DEVELOPER, arguments: { projectId: 3, title: 'Ok', assignedUserId: 'coordinator-1' } });
    expect(taskSvc.createTask).toHaveBeenCalledTimes(1);
    projectSvc.listProjects.mockResolvedValue([]);
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.list', role: TenantRole.CONTRIBUTOR, arguments: {} })).resolves.toBeDefined();
  });

  it('tasks.create is idempotent — a same-title task on the project is returned, not duplicated', async () => {
    // Existing board already has "Ship OKRs"; a re-run with different casing/spacing must dedup.
    taskSvc.listTasks.mockResolvedValue([{ toPlain: () => ({ id: 42, title: 'Ship OKRs', projectId: 3, assignedUserId: 'coordinator-1' }) }]);
    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.create', role: TenantRole.DEVELOPER, arguments: { projectId: 3, title: '  ship   okrs ', assignedUserId: 'coordinator-1' } });
    expect(taskSvc.createTask).not.toHaveBeenCalled();
    expect(res).toMatchObject({ deduped: true, id: 42, title: 'Ship OKRs' });
  });

  it('tasks.list returns open work by default and closed (done, cancelled, archived) on request', async () => {
    const rows = [
      { id: 1, title: 'Open', status: 'todo' },
      { id: 2, title: 'Cancelled', status: 'cancelled' },
      { id: 3, title: 'Done', status: 'done' },
      { id: 4, title: 'Archived', status: 'in_progress', archived: true },
    ];
    // The database's side of the filter contract: scope + status, ordered by id, paged.
    const matching = (filter: { scope: TaskListScope; status?: string }) => rows
      .filter((r) => taskInScope(r, filter.scope) && (filter.status === undefined || r.status === filter.status))
      .sort((x, y) => x.id - y.id);
    taskRepo.findPage.mockImplementation(async (_tenant: number, filter: { scope: TaskListScope; status?: string }, page: { limit: number; offset: number }) => {
      const matched = matching(filter);
      return { tasks: matched.slice(page.offset, page.offset + page.limit).map((r) => ({ toPlain: () => r })), total: matched.length };
    });
    // Index mode reads light rows through the same filter.
    taskRepo.findIndexRows.mockImplementation(async (_tenant: number, filter: { scope: TaskListScope; status?: string }, page: { limit: number; offset: number }) => {
      const matched = matching(filter);
      return { rows: matched.slice(page.offset, page.offset + page.limit), total: matched.length };
    });
    const emptyDb = {
      select: vi.fn(() => {
        const chain: Record<string, unknown> = {};
        const self = () => chain;
        chain.from = self;
        chain.innerJoin = self;
        chain.leftJoin = self;
        chain.where = self;
        chain.orderBy = self;
        chain.groupBy = self;
        chain.limit = async () => [];
        chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve([]).then(resolve);
        return chain;
      }),
    } as never;
    const ids = (res: unknown) => (res as { tasks: Array<{ id: number }> }).tasks.map((t) => t.id);

    const open = await callBuiltinTool(emptyDb, { tenantId: TENANT, tool: 'tasks.list', role: null, arguments: { projectId: 3 } });
    expect(ids(open)).toEqual([1]);
    expect(taskRepo.findPage).toHaveBeenLastCalledWith(TENANT, expect.objectContaining({ projectId: 3, scope: 'open' }), { limit: 50, offset: 0 }, {});

    const closed = await callBuiltinTool(emptyDb, { tenantId: TENANT, tool: 'tasks.list', role: null, arguments: { projectId: 3, scope: 'closed' } });
    expect(ids(closed)).toEqual([2, 3, 4]);
    expect(taskRepo.findPage).toHaveBeenLastCalledWith(TENANT, expect.objectContaining({ projectId: 3, scope: 'closed' }), { limit: 50, offset: 0 }, {});

    // An explicit status is its own scope, so "done" is not emptied by the open default.
    const done = await callBuiltinTool(emptyDb, { tenantId: TENANT, tool: 'tasks.list', role: null, arguments: { projectId: 3, status: 'done' } });
    expect(ids(done)).toEqual([3]);

    // Offset paging walks the whole set in stable id order; slim omits progress.
    const p1 = await callBuiltinTool(emptyDb, { tenantId: TENANT, tool: 'tasks.list', role: null, arguments: { scope: 'all', limit: 2, fields: 'slim' } });
    expect(ids(p1)).toEqual([1, 2]);
    expect(p1).toMatchObject({ total: 4, returned: 2, offset: 0, truncated: true, nextOffset: 2 });
    expect((p1 as { tasks: Array<Record<string, unknown>> }).tasks[0]).not.toHaveProperty('progress');
    const p2 = await callBuiltinTool(emptyDb, { tenantId: TENANT, tool: 'tasks.list', role: null, arguments: { scope: 'all', limit: 2, offset: 2, fields: 'slim' } });
    expect(ids(p2)).toEqual([3, 4]);
    expect(p2).toMatchObject({ offset: 2, truncated: false });
    expect(p2).not.toHaveProperty('nextOffset');

    // `index` is one pipe-delimited line per ticket, paged the same way, so a survey fits a tool-result cap.
    const i1 = await callBuiltinTool(emptyDb, { tenantId: TENANT, tool: 'tasks.list', role: null, arguments: { scope: 'all', limit: 2, fields: 'index' } }) as { lines: string; format: string };
    expect(i1).toMatchObject({ total: 4, returned: 2, offset: 0, truncated: true, nextOffset: 2, format: 'id|status|type|parent|title' });
    expect(i1.lines.split('\n')).toHaveLength(2);
    expect(i1.lines.split('\n')[0]).toMatch(/^1\|/);
    expect(i1).not.toHaveProperty('tasks');
  });

  it('enforces tenant ownership on tasks.update (via the project lookup)', async () => {
    taskSvc.getTask.mockResolvedValue({ projectId: 4, toPlain: () => ({ id: 9 }) });
    projectSvc.getProject.mockResolvedValue({ id: 4 });
    taskSvc.updateTask.mockResolvedValue({ toPlain: () => ({ id: 9, title: 'x' }) });
    await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.update', role: TenantRole.DEVELOPER, arguments: { id: 9, title: 'x' } });
    expect(taskSvc.getTask).toHaveBeenCalledWith(9);
    expect(projectSvc.getProject).toHaveBeenCalledWith(4, TENANT); // ownership guard
    expect(taskSvc.updateTask).toHaveBeenCalled();
  });

  it('tasks.archive_many archives each tenant-owned id, restores on archived:false, and reports per-id failures without aborting', async () => {
    // One tenant-scoped UPDATE; id 8 is not in this workspace, so it is not returned.
    // Id 8 is not in this workspace; the rest are written by ONE tenant-scoped UPDATE.
    taskRepo.findTypesByIds.mockImplementation(async (_tenant: number, ids: number[]) => ids.filter((id) => id !== 8).map((id) => ({ id, projectId: 4, taskType: 'task' })));
    taskSvc.archiveMany.mockImplementation(async (_tenant: number, ids: number[]) => ids.map((id) => ({ id, projectId: 4 })));

    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.archive_many', role: TenantRole.DEVELOPER, arguments: { ids: [7, 8, 9] } });
    expect(res).toMatchObject({ archived: [7, 9], count: 2 });
    expect((res as { failed: Array<{ id: unknown; error: string }> }).failed).toEqual([{ id: 8, error: 'Task not found' }]);
    expect(taskSvc.archiveMany).toHaveBeenCalledTimes(1);
    expect(taskSvc.archiveMany).toHaveBeenCalledWith(TENANT, [7, 9], true);

    const back = await callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.archive_many', role: TenantRole.DEVELOPER, arguments: { ids: [7], archived: false } });
    expect(back).toMatchObject({ restored: [7], count: 1 });
    expect(taskSvc.archiveMany).toHaveBeenLastCalledWith(TENANT, [7], false);

    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.archive_many', role: TenantRole.DEVELOPER, arguments: { ids: [] } })).rejects.toThrow(/non-empty/);
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'tasks.archive_many', role: TenantRole.DEVELOPER, arguments: { ids: Array.from({ length: 201 }, (_, i) => i + 1) } })).rejects.toThrow(/capped at 200/);
  });

  it('tasks.get includes implementer activity and stale-delivery evidence', async () => {
    taskSvc.getTask.mockResolvedValue({ projectId: 4, toPlain: () => ({ id: 9, projectId: 4, status: 'in_review' }) });
    projectSvc.getProject.mockResolvedValue({ id: 4 });
    const queryRows = [
      [{ id: 12, agentRef: 'ada', payload: JSON.stringify({ actAsRole: 'product-manager' }), status: 'completed', produced: true, createdAt: new Date('2026-08-10T10:00:00Z'), completedAt: new Date('2026-08-10T11:00:00Z'), total: 1 }],
      [{ executionId: 12, path: 'PRD.md' }],
      [],
      [{ id: 'pr-1' }],
    ];
    let query = 0;
    const activityDb = {
      select: vi.fn(() => {
        const rows = queryRows[query++] ?? [];
        const chain: Record<string, unknown> = {};
        const self = () => chain;
        chain.from = self;
        chain.innerJoin = self;
        chain.where = self;
        chain.orderBy = self;
        chain.limit = async () => rows;
        chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(rows).then(resolve);
        return chain;
      }),
    } as never;

    const result = await callBuiltinTool(activityDb, { tenantId: TENANT, tool: 'tasks.get', role: null, arguments: { id: 9 } });

    expect(result).toMatchObject({
      id: 9,
      activity: {
        executionsCount: 1,
        lastExecutionAgentRef: 'ada',
        lastExecutionRole: 'product-manager',
        lastCoderRunProducedCode: false,
        staleImplementation: true,
      },
    });
  });

  it('throws on an unknown tool', async () => {
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'projects.nuke', role: null, arguments: {} })).rejects.toThrow(/Unknown built-in tool/);
  });

  it('agents.list reads ide_agents, not the legacy agents table', async () => {
    const fromTables: unknown[] = [];
    const listDb = {
      select: vi.fn(() => {
        const chain: Record<string, unknown> = {};
        const self = () => chain;
        chain.from = (table: unknown) => { fromTables.push(table); return chain; };
        chain.where = self;
        chain.orderBy = self;
        chain.limit = async () => [];
        chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve([]).then(resolve);
        return chain;
      }),
    } as never;
    await callBuiltinTool(listDb, { tenantId: TENANT, tool: 'agents.list', role: null, arguments: {} });
    expect(fromTables).toEqual([ideAgents]);
  });

  it('registered_agents.list reads agent_registrations, not the legacy agents table', async () => {
    const fromTables: unknown[] = [];
    const listDb = {
      select: vi.fn(() => {
        const chain: Record<string, unknown> = {};
        const self = () => chain;
        chain.from = (table: unknown) => { fromTables.push(table); return chain; };
        chain.where = self;
        chain.orderBy = self;
        chain.limit = async () => [];
        chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve([]).then(resolve);
        return chain;
      }),
    } as never;
    await callBuiltinTool(listDb, { tenantId: TENANT, tool: 'registered_agents.list', role: null, arguments: {} });
    expect(fromTables).toEqual([agentRegistrations]);
  });
});

describe('attachments tools (Brain uploads, R2-backed)', () => {
  // A fake R2 bucket over an in-memory Map — get/head/put are all the tools use.
  const fakeEnv = (store: Map<string, string>) => ({
    UPLOADS: {
      get: async (k: string) => (store.has(k) ? { text: async () => store.get(k)! } : null),
      head: async (k: string) => (store.has(k) ? { httpMetadata: { contentType: 'text/markdown' }, customMetadata: { originalName: 'ROADMAP.md' } } : null),
      put: async (k: string, v: string) => { store.set(k, String(v)); },
    },
  }) as never;

  it('attachments.read returns a paginated window for a tenant-owned key', async () => {
    const store = new Map([[`${TENANT}/u/rm.md`, 'HELLO WORLD']]);
    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'attachments.read', role: null, arguments: { key: `${TENANT}/u/rm.md`, offset: 0, limit: 5 }, env: fakeEnv(store) });
    expect(res).toMatchObject({ key: `${TENANT}/u/rm.md`, content: 'HELLO', offset: 0, returned: 5, total: 11, truncated: true });
  });

  it('attachments.read refuses a key owned by another tenant', async () => {
    const store = new Map([['99/u/secret.md', 'top secret']]);
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'attachments.read', role: null, arguments: { key: '99/u/secret.md' }, env: fakeEnv(store) })).rejects.toThrow(/not found/);
  });

  it('attachments.write overwrites an owned attachment in place (the real write-back path)', async () => {
    const store = new Map([[`${TENANT}/u/rm.md`, 'old body']]);
    const res = await callBuiltinTool(db, { tenantId: TENANT, tool: 'attachments.write', role: TenantRole.DEVELOPER, arguments: { key: `${TENANT}/u/rm.md`, content: 'new body' }, env: fakeEnv(store) });
    expect(res).toMatchObject({ key: `${TENANT}/u/rm.md`, size: 8, updated: true });
    expect(store.get(`${TENANT}/u/rm.md`)).toBe('new body');
  });

  it('attachments.read refuses a PRIVATE key (a data subject export) even for its own tenant', async () => {
    const key = `${TENANT}/private/dsr/abc.json`;
    const store = new Map([[key, '{"email":"subject@example.com"}']]);
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'attachments.read', role: null, arguments: { key }, env: fakeEnv(store) })).rejects.toThrow(/not found/);
  });

  it('attachments.write will not overwrite a PRIVATE key, and leaves it untouched', async () => {
    const key = `${TENANT}/private/dsr/abc.json`;
    const store = new Map([[key, 'original']]);
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'attachments.write', role: TenantRole.DEVELOPER, arguments: { key, content: 'tampered' }, env: fakeEnv(store) })).rejects.toThrow(/not found/);
    expect(store.get(key)).toBe('original');
  });

  it('attachments.write will not create/overwrite a missing or foreign key', async () => {
    const store = new Map<string, string>();
    await expect(callBuiltinTool(db, { tenantId: TENANT, tool: 'attachments.write', role: TenantRole.DEVELOPER, arguments: { key: `${TENANT}/u/nope.md`, content: 'x' }, env: fakeEnv(store) })).rejects.toThrow(/not found/);
    expect(store.size).toBe(0);
  });
});
