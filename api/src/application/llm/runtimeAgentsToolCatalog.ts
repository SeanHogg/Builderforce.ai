import { runtimeAgentsToolCatalog as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * The RUNTIME AGENTS tool catalog — `runtime.agents.list`, spread into `builtinMcpService`'s `CATALOG`
 * (docs/specs/make.md W12 "define agents without code").
 *
 * An agent is DECLARED in the project's manifest (`builderforce.json`, `agents.<id>`), which the API holds, and RUN by the host
 * that has the project's WebContainer open, which the API cannot reach. So this catalog reads declarations and nothing else:
 * launching, assigning and stopping the workforce are the host's own `runtime.workforce_*` tools, served where the run is.
 *
 * Every refusal is `{ ok: false, code, error, … }` with a stable `code` the model can act on.
 */
import { advertisedName } from './toolNaming';
import { manifestHasErrors, parseManifest, type AppManifest } from '@seanhogg/builderforce-webcontainers-core/manifest';
import { MANIFEST_PATH } from '@builderforce/app-detect/manifest';
import { PROJECT_MANIFEST_FILES, isRecord, issueReport, ownedProjectId, type ManifestFileStore } from './appManifestToolCatalog';
import { type BuiltinTool } from './builtinToolContext';
import { N, obj, type Json } from './builtinToolSchema';

function refusal(code: 'manifest-missing' | 'manifest-invalid', error: string, details?: Json): Json {
  return { ok: false as const, code, error, ...details };
}

/** What a reader needs of one declaration: who it is, its role (never a model), and the tools it is allowed. */
function declaredAgents(manifest: AppManifest): Array<{ id: string; role: string | null; tools: string[] }> {
  const agents = isRecord(manifest.agents) ? manifest.agents : {};
  return Object.entries(agents).filter((entry): entry is [string, Json] => isRecord(entry[1])).map(([id, declaration]) => {
    const role = declaration.role ?? declaration.workload;
    return {
      id,
      role: typeof role === 'string' ? role : null,
      tools: Array.isArray(declaration.tools) ? declaration.tools.filter((tool): tool is string => typeof tool === 'string') : [],
    };
  });
}

/** `runtime.agents.list` over the project's own files, or a store a test supplies. */
export function runtimeAgentsListTool(files: ManifestFileStore = PROJECT_MANIFEST_FILES): BuiltinTool {
  return {
    ...definitions['runtime.agents.list'],
    description:
      "List the agents declared in the project's app manifest (builderforce.json): each id, its role and its tool allowlist. "
      + `Declare a new one with ${advertisedName('app_manifest.add_agent')}. This reads the declarations; it does not say whether an agent is running.`,
    parameters: obj({ projectId: { ...N, description: "The project whose manifest declares the agents (must be the caller's own)." } }, ['projectId']),
    run: async (ctx, a) => {
      const projectId = await ownedProjectId(ctx, a.projectId);
      if (typeof projectId !== 'number') return projectId;
      const stored = await files.read(ctx, projectId);
      if (!stored) return refusal('manifest-missing', `The project has no app manifest (${MANIFEST_PATH}).`, { projectId });
      const { manifest, issues } = parseManifest(stored.text);
      if (!manifest) return refusal('manifest-invalid', 'The project manifest does not parse.', { projectId, path: stored.path, ...issueReport(issues) });
      if (manifestHasErrors(issues)) {
        return refusal('manifest-invalid', 'The project manifest is invalid; fix it before using its agents.', { projectId, ...issueReport(issues) });
      }
      return { ok: true, projectId, agents: declaredAgents(manifest) };
    },
  };
}

export const RUNTIME_AGENTS_TOOLS: BuiltinTool[] = [runtimeAgentsListTool()];
