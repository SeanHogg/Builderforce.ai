/**
 * The APP MANIFEST tool catalog — `app_manifest.schema`, `app_manifest.validate` and
 * the two writes `app_manifest.add_agent` and `app_manifest.add_agent_team`, spread into `builtinMcpService`'s `CATALOG` (docs/specs/make.md
 * "W11 contract — the app manifest ai resource" §8; W12 "define agents without code").
 *
 * There is exactly one schema and one validator: the runtime's own, from
 * `@seanhogg/builderforce-webcontainers-core/manifest` (the pure core export). This file only
 * adapts them to the tool shape; it never restates a field, rule or capability.
 *
 * `add_agent` is the one WRITE. The manifest file is the only store of a declared agent, so
 * the tool reads `builderforce.json`, merges the declaration, runs the runtime's validator
 * over the RESULT and writes it back only when that reports no error. A refusal carries the
 * validator's own typed issues (`agent-model-id`, `policy-widening`, …) and writes nothing.
 *
 * `add_agent_team` adds a whole starter-kit agent team (its agents, the `ai` resource they run
 * on, its capabilities and its brief files) through the shared use case `applyAgentTeam`
 * (`@builderforce/ide-templates/kits`) — the same one VS Code and the Creation Canvas call. This
 * file keeps only the I/O: read the manifest and the team's files, write what the use case returns.
 */
import {
  APP_MANIFEST_SCHEMA_V1,
  BUILTIN_CAPABILITIES,
  RESOURCE_CAPABILITIES,
  describeManifestIssue,
  environmentsOf,
  manifestHasErrors,
  parseManifest,
  toApplicationSpec,
  validateManifest,
  type AppManifest,
  type ManifestIssue,
  type ManifestTargetId,
} from '@seanhogg/builderforce-webcontainers-core/manifest';
import { MANIFEST_PATH, MANIFEST_READ_PATHS, previewManifestSchema, readChildRoots, readResourceBudget, previewNetworkIssue } from '@builderforce/app-detect/manifest';
import { PREVIEW_DEFAULT_EGRESS } from '@seanhogg/builderforce-webcontainers/preview-headers';
import { agentTeamFiles, applyAgentTeam, listAgentTeamParts } from '@builderforce/ide-templates/kits';
import { ownedProjectId } from './ownedProjectId';
import { ReplayRouteError, replayRoute, type BuiltinCtx, type BuiltinTool } from './builtinToolContext';

/**
 * The caller's own project, or a tool error — THE access check a project-scoped manifest
 * (or `runtime.agents.*`) tool runs before it reads or writes anything. It is the same tenant
 * boundary the blueprint catalog uses (`./ownedProjectId`), re-exported here so there is exactly one.
 */
export { ownedProjectId };

import { N, obj, S, type Json } from './builtinToolSchema';

const TARGETS: readonly ManifestTargetId[] = ['browser', 'cloudflare', 'aws', 'azure', 'gcp'];
const DEFAULT_TARGET: ManifestTargetId = 'browser';

/** A short field guide beside the schema, so the agent need not infer the rules from it. */
const FIELD_GUIDE = [
  'version must be 1.',
  'Every service requires `runtime` and `command`.',
  'A service `role` is one of the roles the schema enumerates; `uses` names resources declared in `resources`.',
  'An `ai` resource gives a service AI_BASE_URL; no key ever lives in the process or the repo.',
  'Environment overrides (`environments`) may only change entries the base manifest already has.',
];

function manifestToolError(message: string, details?: Json): Json {
  return { ok: false as const, error: message, ...details };
}

function isTarget(raw: unknown): raw is ManifestTargetId {
  return typeof raw === 'string' && (TARGETS as readonly string[]).includes(raw);
}

/** Each issue as the typed record plus the one-line sentence a person reads. */
function describeIssues(issues: readonly ManifestIssue[]): Array<ManifestIssue & { message: string }> {
  return issues.map((issue) => ({ ...issue, message: describeManifestIssue(issue) }));
}

/** The issues split the way every manifest tool replies with them. */
export function issueReport(issues: readonly ManifestIssue[]) {
  const described = describeIssues(issues);
  return {
    errors: described.filter((i) => i.severity === 'error'),
    warnings: described.filter((i) => i.severity !== 'error'),
    issues: described,
  };
}

export function isRecord(value: unknown): value is Json {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** The project's manifest file as stored: the path it was read from, and its text. */
interface StoredManifest {
  path: string;
  text: string;
}

/**
 * Where the manifest lives — the project's own files. A port, so the write path is tested
 * without a Worker; the default replays the project file routes, which carry their own
 * write gate and archive the version they replace.
 */
export interface ManifestFileStore {
  /** The manifest, canonical path first then the legacy ones; null when the project has none. */
  read(ctx: BuiltinCtx, projectId: number): Promise<StoredManifest | null>;
  /** Write the manifest to its canonical path (a legacy file is read, never written). */
  write(ctx: BuiltinCtx, projectId: number, text: string): Promise<void>;
}

const projectFileRoute = (projectId: number, path: string) =>
  `/api/projects/${projectId}/files/${path.split('/').map(encodeURIComponent).join('/')}`;

/**
 * Any text file of the project, by project-relative path — the port the team tool reads and
 * writes its agent briefs through. The default replays the same project file routes as the
 * manifest store (their write gate and version archive included).
 */
export interface ProjectTextFileStore {
  /** The file's text; undefined when the project has no such file. */
  read(ctx: BuiltinCtx, projectId: number, path: string): Promise<string | undefined>;
  write(ctx: BuiltinCtx, projectId: number, path: string, text: string): Promise<void>;
}

export const PROJECT_TEXT_FILES: ProjectTextFileStore = {
  async read(ctx, projectId, path) {
    try {
      const body = await replayRoute(ctx, 'GET', projectFileRoute(projectId, path));
      // The route answers text; `replayRoute` hands JSON text back already parsed.
      return typeof body === 'string' ? body : JSON.stringify(body);
    } catch (error) {
      if (error instanceof ReplayRouteError && error.status === 404) return undefined;
      throw error;
    }
  },
  async write(ctx, projectId, path, text) {
    await replayRoute(ctx, 'PUT', projectFileRoute(projectId, path), undefined, { rawText: text });
  },
};

/** The manifest store over {@link PROJECT_TEXT_FILES}: canonical path first, then the legacy ones. */
export const PROJECT_MANIFEST_FILES: ManifestFileStore = {
  async read(ctx, projectId) {
    for (const path of MANIFEST_READ_PATHS) {
      const text = await PROJECT_TEXT_FILES.read(ctx, projectId, path);
      // Missing at this path is the next path's turn.
      if (text !== undefined) return { path, text };
    }
    return null;
  },
  async write(ctx, projectId, text) {
    await PROJECT_TEXT_FILES.write(ctx, projectId, MANIFEST_PATH, text);
  },
};

interface AppManifestToolDeps {
  files: ManifestFileStore;
  /** The project's other files (the team's agent briefs). */
  projectFiles: ProjectTextFileStore;
}

/**
 * The manifest with `agent` declared as `agents.<id>`. `capabilities.agents` is enabled
 * (with no ceilings of its own) when the manifest has not enabled it yet — declaring an
 * agent IS opting into the capability; a manifest that already sets ceilings keeps them.
 */
function withAgent(manifest: AppManifest, id: string, agent: Json): AppManifest {
  const capabilities = isRecord(manifest.capabilities) ? manifest.capabilities : {};
  const agents = isRecord(manifest.agents) ? manifest.agents : {};
  return {
    ...manifest,
    capabilities: Object.hasOwn(capabilities, 'agents') ? capabilities : { ...capabilities, agents: {} },
    agents: { ...agents, [id]: agent },
  } as AppManifest;
}

async function addAgent(deps: AppManifestToolDeps, ctx: BuiltinCtx, a: Json): Promise<Json> {
  const projectId = await ownedProjectId(ctx, a.projectId);
  if (typeof projectId !== 'number') return projectId;
  const id = typeof a.id === 'string' ? a.id.trim() : '';
  if (!id) return manifestToolError('Pass the agent `id` (its key under `agents`).');
  if (!isRecord(a.agent)) return manifestToolError('Pass the declaration as `agent` (an object).');

  const stored = await deps.files.read(ctx, projectId);
  if (!stored) {
    return manifestToolError(`The project has no app manifest (${MANIFEST_PATH}); create one before declaring an agent.`, { projectId });
  }
  const parsed = parseManifest(stored.text);
  if (!parsed.manifest || manifestHasErrors(parsed.issues)) {
    return manifestToolError('The project manifest does not parse; nothing was written.', { projectId, path: stored.path, ...issueReport(parsed.issues) });
  }
  if (isRecord(parsed.manifest.agents) && Object.hasOwn(parsed.manifest.agents, id)) {
    return manifestToolError(`An agent "${id}" is already declared; nothing was written.`, { projectId, agentId: id });
  }

  const next = withAgent(parsed.manifest, id, a.agent);
  const issues = validateManifest(next, { capabilities: BUILTIN_CAPABILITIES });
  if (manifestHasErrors(issues)) {
    return manifestToolError('The declaration was refused; nothing was written.', { projectId, agentId: id, ...issueReport(issues) });
  }
  await deps.files.write(ctx, projectId, `${JSON.stringify(next, null, 2)}\n`);
  return {
    ok: true,
    projectId,
    agentId: id,
    path: MANIFEST_PATH,
    agent: a.agent,
    warnings: issueReport(issues).warnings,
    instruction: `The agent is declared. Start a run with runtime.agents.start { projectId: ${projectId}, agentId: "${id}" }.`,
  };
}

/** The agent teams `add_agent_team` offers: the ide-templates registry's own list, never restated here. */
const AGENT_TEAMS: readonly string[] = listAgentTeamParts().map((part) => part.id);

/** What the model is told to do once a team is declared (or already was). */
const TEAM_NEXT_STEP =
  "Restart the app's browser run (it must start after the agents are declared), then call runtime.workforce_launch " +
  'with start:true; a person must accept the grant review in the Agent World before anything runs.';

async function addAgentTeam(deps: AppManifestToolDeps, ctx: BuiltinCtx, a: Json): Promise<Json> {
  const projectId = await ownedProjectId(ctx, a.projectId);
  if (typeof projectId !== 'number') return projectId;
  const team = typeof a.team === 'string' ? a.team.trim() : '';
  if (!team) return manifestToolError(`Pass the \`team\`: one of ${AGENT_TEAMS.join(', ')}.`, { projectId });

  const stored = await deps.files.read(ctx, projectId);
  const paths = agentTeamFiles(team);
  const existing = await Promise.all(paths.map((path) => deps.projectFiles.read(ctx, projectId, path)));
  const existingFiles = Object.fromEntries(paths.map((path, i) => [path, existing[i]]));

  const result = applyAgentTeam({ manifestText: stored?.text, existingFiles, team });
  if (result.invalidManifest) {
    return manifestToolError(
      result.invalidManifest === 'json'
        ? 'The project manifest is not valid JSON; nothing was written.'
        : 'The project manifest is not a JSON object; nothing was written.',
      { projectId, path: stored?.path ?? MANIFEST_PATH },
    );
  }
  if (result.issues.length > 0) {
    // The use case refuses rather than clobbers: a different agent, capability, resource or file is in the way.
    return manifestToolError(
      `The ${team} team was refused; nothing was written. Resolve each issue (or pick another team) and try again.`,
      { projectId, team, issues: result.issues.map(({ code, key, message }) => ({ code, ...(key ? { key } : {}), message })) },
    );
  }

  // The briefs first, then the manifest that names them (the use case's write order).
  const written = Object.keys(result.writes);
  for (const path of written) await deps.projectFiles.write(ctx, projectId, path, result.writes[path]!);
  if (result.manifestText !== undefined) await deps.files.write(ctx, projectId, result.manifestText);

  return {
    ok: true,
    projectId,
    team,
    agents: result.agents,
    unchanged: result.unchanged,
    path: MANIFEST_PATH,
    manifestWritten: result.manifestText !== undefined,
    filesWritten: written,
    instruction: (result.unchanged ? `The ${team} team is already declared; nothing was written. ` : `The ${team} team is declared. `) + TEAM_NEXT_STEP,
  };
}

/** The read-only rows: they take no store. */
const READ_TOOLS: BuiltinTool[] = [
  {
    tool: 'app_manifest.schema',
    mutates: false,
    description:
      'Get the app manifest v1 (builderforce.json) JSON schema (the service schema), a short field guide, and the resource ' +
      'capability matrix for a deployment target (browser, cloudflare, aws, azure, gcp; default browser) — ' +
      'which resources, including the ai resource, that target can host. Read this before writing a manifest.',
    parameters: obj({ target: { ...S, enum: [...TARGETS] } }),
    run: async (_ctx, a) => {
      if (a.target !== undefined && !isTarget(a.target)) {
        return manifestToolError(`Unknown target: expected one of ${TARGETS.join(', ')}`, { target: a.target });
      }
      const target: ManifestTargetId = isTarget(a.target) ? a.target : DEFAULT_TARGET;
      const capabilities = Object.fromEntries(
        Object.entries(RESOURCE_CAPABILITIES).map(([type, row]) => [type, row[target]]),
      );
      return { ok: true, target, schema: previewManifestSchema(APP_MANIFEST_SCHEMA_V1), fieldGuide: FIELD_GUIDE, capabilities };
    },
  },
  {
    tool: 'app_manifest.validate',
    mutates: false,
    description:
      'Validate an app manifest v1 (builderforce.json). Pass the manifest as `content` (a JSON string or an object). ' +
      'Returns { ok, errors, warnings, issues } from the runtime\'s own validator. With `environment`, also reports ' +
      'which resources that environment\'s target declines to host.',
    parameters: obj({ content: { description: 'The manifest: a JSON string or an object.' }, environment: S, projectId: N }),
    run: async (_ctx, a) => {
      if (a.path !== undefined) {
        return manifestToolError('Reading a manifest from the repo is not supported yet: pass the manifest as `content`.');
      }
      const text =
        typeof a.content === 'string' ? a.content
        : a.content && typeof a.content === 'object' ? JSON.stringify(a.content)
        : null;
      if (text === null || !text.trim()) return manifestToolError('Pass the manifest as `content` (a JSON string or an object).');

      const parsed = parseManifest(text);
      const issues: ManifestIssue[] = [...parsed.issues];
      let declined: Array<{ id: string; reason: string }> = [];
      if (parsed.manifest) {
        const budgetIssue = readResourceBudget(parsed.manifest).issue ?? readChildRoots(parsed.manifest).issue;
        if (budgetIssue) issues.push({ code: 'invalid-value', severity: 'error', path: budgetIssue });
        issues.push(...validateManifest(parsed.manifest));
        if (typeof a.environment === 'string' && a.environment.trim()) {
          const projectId = Number.isFinite(Number(a.projectId)) ? String(Number(a.projectId)) : 'validate';
          const environment = a.environment.trim();
          if (environmentsOf(parsed.manifest)[environment]?.target === 'browser') {
            const denied = previewNetworkIssue(parsed.manifest, environment, PREVIEW_DEFAULT_EGRESS);
            if (denied) issues.push(denied);
          }
          const spec = toApplicationSpec(parsed.manifest, environment, { projectId });
          issues.push(...spec.issues);
          declined = spec.declined;
        }
      }
      return {
        ok: !manifestHasErrors(issues),
        ...issueReport(issues),
        ...(declined.length ? { declined } : {}),
      };
    },
  },
];

/** The catalog over a manifest store; `APP_MANIFEST_TOOLS` is it over the project's files. */
export function createAppManifestTools(deps: AppManifestToolDeps): BuiltinTool[] {
  return [
    ...READ_TOOLS,
    {
      tool: 'app_manifest.add_agent',
      mutates: true,
      description:
        "Declare an autonomous agent in the project's app manifest (builderforce.json) without writing code. " +
        'Pass `projectId`, the agent `id` (its key under `agents`) and the declaration as `agent`: a `role` or ' +
        '`workload` (never a model id), an optional `instructions` path, `tools` (catalog keys; [] is allowed), ' +
        '`triggers` ({ manual: true } | { cron, timezone? } | { service, event }) and `budget` ({ tokens, usd, steps }). ' +
        'The merged manifest is checked by the runtime\'s validator; any error refuses the declaration with typed ' +
        'issues and writes nothing. Enables `capabilities.agents` when the manifest has not yet.',
      parameters: obj({
        projectId: N,
        id: S,
        agent: { type: 'object', description: 'The agent declaration (the manifest\'s `agents.<id>`).', additionalProperties: true },
      }, ['projectId', 'id', 'agent']),
      run: (ctx, a) => addAgent(deps, ctx, a),
    },
    {
      tool: 'app_manifest.add_agent_team',
      mutates: true,
      description:
        "Add a whole agent team to the project's app manifest (builderforce.json) in one step — prefer this to declaring " +
        'agents one at a time with app_manifest.add_agent. The team brings its agents, the `ai` resource they run on, ' +
        'its capabilities and its agent brief files, so the launched workforce has a model. ' +
        `Pass \`projectId\` and \`team\`: ${AGENT_TEAMS.join(' | ')}. Works with or without an existing manifest ` +
        '(one is created when there is none). Refuses, writing nothing, when an agent, resource, capability or file the ' +
        'team needs already exists with different content; repeating it changes nothing. Afterwards the app\'s browser ' +
        'run must be restarted before runtime.workforce_launch.',
      parameters: obj({
        projectId: N,
        team: { ...S, enum: [...AGENT_TEAMS], description: 'The agent team to add.' },
      }, ['projectId', 'team']),
      run: (ctx, a) => addAgentTeam(deps, ctx, a),
    },
  ];
}

export const APP_MANIFEST_TOOLS: BuiltinTool[] = createAppManifestTools({ files: PROJECT_MANIFEST_FILES, projectFiles: PROJECT_TEXT_FILES });
