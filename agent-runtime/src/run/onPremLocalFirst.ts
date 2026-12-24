/**
 * onPremLocalFirst — the ON-PREM ticket run's model transport, local first (OWN-G011,
 * docs/specs/own-model.md §5 "agent-runtime").
 *
 * A run whose model is an on-device ref — `local/bfi-serve/<model>`, `local/bfi/<model>`, or a
 * tenant's own GGUF (`local/bfi/tenant-<artifactId>`, `@seanhogg/builderforce-local-inference`
 * `tenantModelRef`) — is served by the machine's bfi engine (`bfi serve`, found through its
 * discovery file: `infra/synapse-endpoint.ts` over `local-inference`'s `parseBfiDiscovery`). Any
 * other model goes to the gateway, as it always did.
 *
 * The failover rule is the shared one (`runLocalFirst`): the local attempt first, then the gateway
 * with the model left to its routing — unless the run PINNED the model (`request.strict`), when a
 * local failure is the run's failure (a pin is never silently swapped). bfi-serve speaks the
 * OpenAI wire, so the local leg is the same `gatewayModelTransport` pointed at its endpoint: one
 * wire client, no second model-dispatch stack (the embedded runner's Ollama / node-llama-cpp
 * branches are gone, INF-G014).
 *
 * Every tenant-model serve records one `own_model.serve` span (`@builderforce/model-artifact`
 * `startStage`, §4a) through the host's span poster (`telemetryService.emitSpan` → `POST
 * /api/telemetry/spans` with the host key). Metrics a non-streaming call cannot see (first token,
 * load, resident bytes, cache) are left out and LISTED by the span (`missingMetrics`), never invented.
 */

import { gatewayModelTransport } from "@builderforce/agent-run/gateway-transport";
import type { ModelCompletion, ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { startStage, type OwnModelSpan } from "@builderforce/model-artifact";
import {
  parseLocalModelRef, runLocalFirst, tenantRowTraceId, type LocalCatalogModel, type LocalEndpoint, type LocalFirstAttempt,
} from "@seanhogg/builderforce-local-inference";
import { storedTenantRows } from "@builderforce/agent-tools/node-bfi-host";
import { onPremModelStoreDir } from "../agents/knowledge/index/onPremEmbedder.js";
import { readSynapseEndpoint } from "../infra/synapse-endpoint.js";
import { telemetryService } from "../infra/workflow-telemetry.js";
import { logWarn } from "../logger.js";

/** The local runtimes an on-prem host serves through `bfi serve`. */
const BFI_RUNTIMES: ReadonlySet<string> = new Set(["bfi-serve", "bfi"]);
/** The model-id prefix a tenant's own artifact has on its engine (`local-inference` `tenantModelRef`). */
const TENANT_MODEL_ID_PREFIX = "tenant-";

export interface OnPremLocalFirstDeps {
  /** The gateway transport: every non-local model, and the fallback. */
  gateway: ModelTransport;
  /** The bfi engine's endpoint, read per call (the engine may restart on another port). Default: its discovery file. */
  endpoint?: () => Promise<LocalEndpoint | null>;
  /** The transport to a local OpenAI-compatible endpoint. Default: the gateway wire client pointed at it. */
  local?: (endpoint: LocalEndpoint) => ModelTransport;
  /** Where an `own_model.serve` span goes. Default: the host's span poster. */
  postSpan?: (span: OwnModelSpan) => void;
  /** The tenant row a bfi model id names, for its artifact's journey trace. Default: the machine store's sidecar rows. */
  tenantRow?: (bfiModel: string) => Pick<LocalCatalogModel, "source"> | undefined;
  clock?: () => number;
  /** The models whose served span was already posted (a tenant model spans once per process). Default: the process-wide set. */
  spanned?: Set<string>;
}

/** The tenant models whose first successful serve was spanned in this process (the VSIX's `withTenantDecodeSpans` rule). */
const processSpanned = new Set<string>();

/** The machine store's tenant row for a bfi model id (`storedTenantRows`: the rows the store downloaded, with their trace). */
function storedTenantRow(bfiModel: string): LocalCatalogModel | undefined {
  return storedTenantRows(onPremModelStoreDir(), (line) => logWarn(`[on-prem] ${line}`)).find((row) => row.model === bfiModel);
}

/** The bare bfi model id a ref names, or null when the ref does not run on this machine's bfi engine. */
export function bfiModelOf(model: string | undefined): string | null {
  const parsed = parseLocalModelRef(model);
  return parsed && BFI_RUNTIMES.has(parsed.provider) ? parsed.model : null;
}

/** The local leg's default transport: bfi serve speaks the OpenAI wire. */
function bfiTransport(endpoint: LocalEndpoint): ModelTransport {
  return gatewayModelTransport({ baseUrl: endpoint.baseUrl.replace(/\/v1\/?$/, ""), apiKey: endpoint.token ?? "" });
}

/** The span poster every on-prem serve writes through (the linked host's telemetry, a no-op when unlinked). */
const hostSpanPoster = (span: OwnModelSpan): void => telemetryService.emitSpan(span as unknown as Record<string, unknown>);

/** The `own_model.serve` span of one tenant-model serve. */
export function serveSpan(timer: ReturnType<typeof startStage>, model: string, completion: ModelCompletion | undefined, wallMs: number, error?: unknown): OwnModelSpan {
  const output = completion?.usage?.outputTokens;
  return timer.finish(
    {
      engine: "bfi",
      host: "on-prem",
      ...(output !== undefined && wallMs > 0 ? { decodeTokensPerSec: Math.round((output / wallMs) * 1000 * 100) / 100 } : {}),
    },
    error,
    {
      model,
      ...(completion?.usage?.inputTokens !== undefined ? { inputTokens: completion.usage.inputTokens } : {}),
      ...(output !== undefined ? { outputTokens: output } : {}),
    },
  );
}

/** The on-prem model transport: a bfi-served model locally, failing over to the gateway; everything else as before. */
export function onPremLocalFirstTransport(deps: OnPremLocalFirstDeps): ModelTransport {
  const endpointOf = deps.endpoint ?? readSynapseEndpoint;
  const localOf = deps.local ?? bfiTransport;
  const postSpan = deps.postSpan ?? hostSpanPoster;
  const tenantRowOf = deps.tenantRow ?? storedTenantRow;
  const clock = deps.clock ?? Date.now;
  const spanned = deps.spanned ?? processSpanned;
  const { gateway } = deps;

  return {
    ...(gateway.window ? { window: (model: string) => gateway.window!(model) } : {}),
    ...(gateway.maxOutput ? { maxOutput: (model: string) => gateway.maxOutput!(model) } : {}),
    async complete(request: ModelRequest, signal?: AbortSignal): Promise<ModelCompletion> {
      const bfiModel = bfiModelOf(request.model);
      if (!bfiModel) return gateway.complete(request, signal);
      const endpoint = await endpointOf();
      const plan: LocalFirstAttempt[] = [
        ...(endpoint ? [{ kind: "local" as const, ref: request.model!, provider: "bfi-serve" as const, model: bfiModel, endpoint }] : []),
        // A pinned model is never swapped: no cloud leg. Otherwise the gateway routes (a local ref names nothing it serves).
        ...(request.strict ? [] : [{ kind: "cloud" as const }]),
      ];
      if (plan.length === 0) throw new Error(`local_runtime_unreachable: ${request.model} is pinned to this machine's bfi engine, and no bfi serve is running`);
      const tenant = bfiModel.startsWith(TENANT_MODEL_ID_PREFIX);
      const { result } = await runLocalFirst(plan, async (attempt) => {
        if (attempt.kind === "cloud") {
          const { model: _local, strict: _strict, ...routed } = request;
          return gateway.complete(routed, signal);
        }
        // The serve span joins the artifact's journey (its row's trace), else a fresh crypto-random one.
        const timer = tenant ? startStage("serve", tenantRowTraceId(tenantRowOf(bfiModel)), clock) : undefined;
        const startedAt = clock();
        try {
          const completion = await localOf(attempt.endpoint).complete({ ...request, model: attempt.model }, signal);
          // One serve span per model per process: every later serve is the same journey step, not a new event.
          if (timer && !spanned.has(request.model!)) {
            spanned.add(request.model!);
            postSpan(serveSpan(timer, request.model!, completion, clock() - startedAt));
          }
          return { ...completion, model: completion.model ?? request.model! };
        } catch (error) {
          if (timer) postSpan(serveSpan(timer, request.model!, undefined, clock() - startedAt, error));
          throw error;
        }
      }, {
        ...(signal ? { signal } : {}),
        onAttempt: (record) => {
          if (record.outcome !== "served" && record.attempt.kind === "local") {
            logWarn(`[on-prem] local model ${request.model} did not serve (${record.detail ?? record.outcome}); falling over to the gateway`);
          }
        },
      });
      return result;
    },
  };
}
