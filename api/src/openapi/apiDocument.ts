/**
 * The OpenAPI 3.1 document served at `/api/openapi.json` — the BuilderForce Agents-facing endpoints (P4-4).
 * Declared as data here so the composition root (`index.ts`) only mounts it.
 */
import { OPENAPI_DESCRIPTION, OPENAPI_TITLE, OPENAPI_VERSION } from './schema';

type OperationSummary = { summary: string; operationId: string; tags: string[] };

const op = (summary: string, operationId: string, tag: string): OperationSummary => ({ summary, operationId, tags: [tag] });

const PATHS: Record<string, Record<string, OperationSummary>> = {
  '/api/agent-registrations': {
    get: op('List canonical agent registrations', 'listAgentRegistrations', 'Agents'),
    post: op('Register an agent runtime', 'registerAgent', 'Agents'),
  },
  '/api/agent-registrations/frameworks': { get: op('List supported frameworks and protocols', 'listAgentFrameworks', 'Agents') },
  '/api/agent-registrations/{id}/capabilities': { post: op('Report discovered agent capabilities and health', 'reportAgentCapabilities', 'Agents') },
  '/api/agent-hosts': { post: op('Register a BuilderForce Agents instance', 'registerAgentHost', 'AgentHosts') },
  '/api/agent-hosts/{id}/heartbeat': { patch: op('Send heartbeat', 'heartbeat', 'AgentHosts') },
  '/api/agent-hosts/{id}/forward': { post: op('Forward a remote task to a agentHost', 'forwardTask', 'AgentHosts') },
  '/api/agent-hosts/{id}/context-bundle': { get: op('Get last-synced .builderforce/ context bundle', 'getContextBundle', 'AgentHosts') },
  '/api/agent-hosts/fleet': { get: op('List online agentHosts in the fleet', 'getFleet', 'AgentHosts') },
  '/api/telemetry/spans': {
    post: op('Ingest telemetry spans', 'ingestSpans', 'Telemetry'),
    get: op('Query telemetry spans', 'querySpans', 'Telemetry'),
  },
  '/api/workflows': {
    post: op('Register a workflow', 'registerWorkflow', 'Workflows'),
    get: op('List workflows', 'listWorkflows', 'Workflows'),
  },
  '/api/workflows/{id}/graph': { get: op('Get workflow dependency graph', 'getWorkflowGraph', 'Workflows') },
  '/api/teams/memory': {
    post: op('Store a team memory entry', 'postTeamMemory', 'Teams'),
    get: op('Get recent team memory entries', 'getTeamMemory', 'Teams'),
  },
  '/api/import/kinds': { get: op('List importable record kinds and their columns', 'listImportKinds', 'Import') },
  '/api/import/{kind}': { post: op('Import rows into a record kind (dryRun validates only)', 'importRows', 'Import') },
};

/** The document for `apiVersion`. */
export function buildOpenApiDocument(apiVersion: string) {
  return {
    openapi: OPENAPI_VERSION,
    info: { title: OPENAPI_TITLE, description: OPENAPI_DESCRIPTION, version: apiVersion },
    servers: [
      { url: 'https://builderforce.ai/gateway', description: 'Production (primary domain — one whitelisted host for all traffic; prefer this)' },
      { url: 'https://api.builderforce.ai', description: 'Production (direct API subdomain)' },
    ],
    paths: PATHS,
  };
}
