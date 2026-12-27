import {
  fetchMcpToolEntries,
  mcpActionsFrom,
  type BrainAction,
} from '@seanhogg/builderforce-brain-embedded';
import { createMcpCatalogCache } from '@seanhogg/builderforce-mcp';
import { brainConfig } from '@/lib/brain/runtime';
import { guestBrainConfig } from '@/lib/brain/guestRuntime';
import { webPlatformMode } from '@/lib/localFirst/webInferenceMode';
import { GUEST_RESEARCH_ACTIONS } from '@/lib/guestResearchActions';
import { loadGuestCareerActions } from '@/lib/guestCareerActions';
import { recordedFailure } from '@/lib/reportError';
import { localRuntimeToolRouter, webPlatformWireToolName } from '@/lib/runTarget/runtimeTools/runtimeToolRoute';

/**
 * The canvas's tool CATALOG, as data (PRD 51): the board's `canvas_*` actions, the tenant's MCP entries and the guest packs.
 * Which of them the model is shown each turn is the shared selector's (`selectToolsForTurn`, the one tool ranker, the default tool
 * limit); this only says what exists on this board right now.
 */
export interface CanvasToolCatalog {
  actions: BrainAction[];
  /** Provider names from the authenticated MCP relay catalog. */
  wireToolNames: Array<{ name: string; wireName: string }>;
}

// Share the VSIX relay cache policy. Only catalog data can be reused. Actions
// and their routing and approval callbacks belong to the current board.
const tenantCatalog = createMcpCatalogCache<Awaited<ReturnType<typeof fetchMcpToolEntries>>>();

async function canvasEntries(transport: typeof brainConfig.transport) {
  const token = transport.getToken?.();
  const load = () => fetchMcpToolEntries(transport);
  if (!token) {
    tenantCatalog.clear();
    return load();
  }
  const entries = await tenantCatalog.get(JSON.stringify([transport.baseUrl, token]), load);
  // A workspace switch while the catalog was in flight invalidates this turn's entries.
  return transport.getToken() === token ? entries : [];
}

export async function loadCanvasToolCatalog(persistence: 'local' | 'server', canvasActions: readonly BrainAction[]): Promise<CanvasToolCatalog> {
  const transport = (persistence === 'server' ? brainConfig : guestBrainConfig).transport;
  let mcpActions: BrainAction[] = [];
  if (persistence === 'server') {
    try {
      // `runtime.*` tools answer where the app runs (a browser run in this tab or another), not always through the gateway relay.
      mcpActions = mcpActionsFrom(await canvasEntries(transport), transport, undefined, localRuntimeToolRouter, webPlatformWireToolName);
    } catch (error) {
      // Canvas-native AI remains useful if an MCP extension is temporarily down, but the missing catalog is REPORTED, not hidden.
      recordedFailure('Reading the MCP tool catalog for the canvas', undefined)(error);
    }
  }
  // A logged-out board has no tenant and so no MCP catalog, which is where research lives. These carry the SAME names as the MCP ones
  // (see guestResearchActions), so one system prompt is correct on both. Career tools are pure over text the visitor supplies; their
  // catalogue is a platform read, so under Local only they are skipped.
  const researchActions = persistence === 'server' ? [] : GUEST_RESEARCH_ACTIONS;
  const careerActions = persistence === 'server' || webPlatformMode() === 'local-only' ? [] : await loadGuestCareerActions();
  return {
    actions: [...canvasActions, ...mcpActions, ...researchActions, ...careerActions],
    wireToolNames: mcpActions.flatMap(({ name, wireName }) => wireName ? [{ name, wireName }] : []),
  };
}
