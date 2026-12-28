import { advertisedToolName as advertisedName, resolveAdvertisedToolName } from '../toolNaming.js';
import { CLOUD_AGENT_PLATFORM_TOOLS } from './cloudAgentToolset.js';
import type { Json } from './builtinToolSchema.js';

export interface BuiltinTool<Context> {
  tool: string;
  description: string;
  parameters: Json;
  mutates: boolean;
  run(ctx: Context, args: Json): Promise<unknown>;
}

// Registration order determines first-match dispatch and the model's prompt prefix.
const order = [
  'CREATIVE_TOOLS',
  'COMPLIANCE_TOOLS',
  'SESSION_TOOLS',
  'CANVAS_BOARD_TOOLS',
  'SALES_TOOLS',
  'PROJECTS_TOOLS',
  'TASKS_TOOLS',
  'DELTA_TOOLS',
  'SECURITY_TOOLS',
  'INCIDENT_TOOLS',
  'SPECS_TOOLS',
  'ROADMAP_TOOLS',
  'LEGAL_TOOLS',
  'STRATEGY_TOOLS',
  'LIBRARY_TOOLS',
  'SPECS_WRITE_TOOLS',
  'APPROVALS_TOOLS',
  'CHATS_TOOLS',
  'DASHBOARDS_TOOLS',
  'ALERTS_TOOLS',
  'CLOUD_AGENTS_TOOLS',
  'AGILE_TOOLS',
  'REPOS_TOOLS',
  'BOARDS_TOOLS',
  'MAILBOX_TOOLS',
  'SOCIAL_ADS_TOOLS',
  'INTEGRATIONS_TOOLS',
  'WEB_TOOLS',
  'EXECUTION_TOOLS',
  'PLATFORM_TOOLS',
  'MANAGER_TOOLS',
  'ADMIN_TOOLS',
  'CAREER_TOOLS',
  'DELIVERY_TOOLS',
  'CHAT_DIAGNOSTICS_TOOLS',
  'REPLAY_TOOLS',
  'AGENT_PERSONA_TOOLS',
  'APP_BLUEPRINT_TOOLS',
  'APP_MANIFEST_TOOLS',
  'SITE_DEPLOY_TOOLS',
  'createRuntimeAgentsTools',
  'RUNTIME_PREVIEW_TOOLS',
  'SKILL_LIBRARY_TOOLS',
  'AGENT_ASSIGNMENT_TOOLS',
  'TASK_CENSUS_TOOLS',
  'DEPLOY_STATUS_TOOLS',
  'ROADMAP_ALIGNMENT_TOOLS',
] as const;

type Group = Exclude<typeof order[number], 'createRuntimeAgentsTools'>;
type Sources<T> = Record<Group, readonly T[]> & {
  createRuntimeAgentsTools(options: { catalogKeys(): Set<string> }): readonly T[];
};

export function createBuiltinRegistry<C>(sources: Sources<BuiltinTool<C>>) {
  const entries: BuiltinTool<C>[] = [];
  const exact = new Map<string, BuiltinTool<C>>();
  const advertised = new Map<string, BuiltinTool<C>>();
  for (const group of order) {
    const rows = group === 'createRuntimeAgentsTools'
      ? sources.createRuntimeAgentsTools({ catalogKeys: () => new Set(exact.keys()) })
      : sources[group];
    for (const row of rows) {
      entries.push(row);
      if (!exact.has(row.tool)) exact.set(row.tool, row);
      advertised.set(advertisedName(row.tool), row);
    }
  }

  const cloud = new Map(CLOUD_AGENT_PLATFORM_TOOLS.map(id => [advertisedName(id), id]));
  const chat = 'chats.post_to_brain';
  const allowed = new Set(CLOUD_AGENT_PLATFORM_TOOLS);
  const platform = entries.filter(row => allowed.has(row.tool));
  function resolveCloudAgentPlatformTool(name: string, originatingChatId?: number) {
    if (originatingChatId != null && name === advertisedName(chat)) return chat;
    const key = resolveAdvertisedToolName(name, cloud);
    return key === null ? undefined : cloud.get(key);
  }

  function resolve(id: string) {
    const row = exact.get(id);
    if (row) return row;
    const alias = resolveAdvertisedToolName(id, advertised);
    return alias === null ? undefined : advertised.get(alias);
  }

  function prepare(id: string, raw: unknown, authorize: (tool: string, mutates: boolean) => void,
    validate: (tool: string, parameters: Json, args: unknown) => Json) {
    const entry = resolve(id);
    if (!entry) throw new Error(`Unknown built-in tool '${id}'`);
    authorize(entry.tool, entry.mutates);
    const args = validate(entry.tool, entry.parameters, raw);
    return { entry, execute: (ctx: C) => entry.run(ctx, args) };
  }

  return {
    prepare, resolveCloudAgentPlatformTool,
    mutates: (id: string) => exact.get(id)?.mutates,
    list: (extensionId: string) => entries.map(({ tool, description, parameters, mutates }) =>
      ({ extensionId, tool, name: advertisedName(tool), description, parameters, mutates })),
    platform, originatingChat: exact.get(chat),
  };
}

export { createBuiltinArgumentParser, describeArgumentError, type BuiltinToolArgIssue } from './arguments.js';
