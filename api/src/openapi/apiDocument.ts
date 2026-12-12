/**
 * The OpenAPI 3.1 document served at `/api/openapi.json` — the BuilderForce Agents-facing endpoints (P4-4).
 * Declared as data here so the composition root (`index.ts`) only mounts it.
 */
import { OPENAPI_DESCRIPTION, OPENAPI_TITLE, OPENAPI_VERSION } from './schema';

/** An OpenAPI query parameter (only what the documented operations use). */
type QueryParameter = { name: string; in: 'query'; required: boolean; description: string; schema: Record<string, unknown> };

/** An operation: summary, id and tag; an operation whose inputs are documented carries them too. */
type OperationSummary = {
  summary: string;
  operationId: string;
  tags: string[];
  parameters?: QueryParameter[];
  requestBody?: { required: boolean; content: { 'application/json': { schema: Record<string, unknown> } } };
};

const op = (summary: string, operationId: string, tag: string, inputs: Pick<OperationSummary, 'parameters' | 'requestBody'> = {}): OperationSummary =>
  ({ summary, operationId, tags: [tag], ...inputs });

/** A registered agent's id (`ide_agents.id`), of the authenticated workspace (`teamMemoryRoutes.ts`). */
const AGENT_REF_SCHEMA = { type: 'string', minLength: 1, maxLength: 64 };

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
    post: op('Store a team memory entry', 'postTeamMemory', 'Teams', {
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['runId', 'summary'],
              properties: {
                agentHostId: { type: 'string', description: 'Required unless the call authenticates with an agent-host API key.' },
                runId: { type: 'string' },
                summary: { type: 'string' },
                tags: { type: 'array', items: { type: 'string' } },
                timestamp: { type: 'string' },
                agentRef: { ...AGENT_REF_SCHEMA, description: "Keep the summary as this agent's own memory (agent scope); the agent must belong to the authenticated workspace, else 404." },
              },
            },
          },
        },
      },
    }),
    get: op('Get recent team memory entries', 'getTeamMemory', 'Teams'),
  },
  '/api/teams/memory/recall': {
    get: op("Recall one agent's memory: its own, then the workspace's", 'recallAgentMemory', 'Teams', {
      parameters: [
        { name: 'agentRef', in: 'query', required: true, description: 'The agent whose memory is recalled; it must belong to the authenticated workspace, else 404.', schema: AGENT_REF_SCHEMA },
        { name: 'q', in: 'query', required: true, description: 'What to recall.', schema: { type: 'string', minLength: 1 } },
        { name: 'limit', in: 'query', required: false, description: 'How many entries (default 5, at most 20).', schema: { type: 'integer', minimum: 1, maximum: 20, default: 5 } },
      ],
    }),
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
