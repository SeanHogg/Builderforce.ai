/**
 * The host run's transport: the model route for the turn's choice, signed for the gateway when it needs
 * one. A route that may need BuilderForce is wrapped so an unreachable gateway fails the turn with the
 * localized "pick a model that works without BuilderForce" message (`models/gatewayOffline.ts`); a model
 * the editor calls itself never reaches that wrapper's failure path.
 */

import type * as vscode from "vscode";
import type { BrainStreamFn, ModelFallbackEvent } from "@seanhogg/builderforce-brain-embedded";
import { getApiKey } from "../gateway/gateway";
import { platformHealth } from "../bfApi/platformHealth";
import { localWindowModels, resolveModelRoute, routeRequiresSignIn, routeStream } from "../models/modelRouting";
import type { EffectiveModelChoice } from "../models/modelState";
import { failGatewayWhenUnreachable } from "../models/gatewayOffline";
import type { HostFailoverPolicy } from "./brainRunHostContract";

export async function routeStreamForRun(
  secrets: vscode.SecretStorage,
  onFallback?: (event: ModelFallbackEvent) => void,
  choice?: EffectiveModelChoice,
  failoverPolicy?: HostFailoverPolicy,
): Promise<BrainStreamFn> {
  const route = await resolveModelRoute(secrets, { turn: true, ...(choice ? { choice } : {}) });
  const stream = routeStream(route, await getApiKey(secrets), onFallback, failoverPolicy);
  // Nothing on this machine and no account of the editor's own could take the turn: only the gateway can.
  const gatewayOnly = routeRequiresSignIn(route) && !route.accounts;
  // A pinned local route and Local only never involve the gateway.
  if (route.local || route.inferenceMode === "local-only") return stream;
  return failGatewayWhenUnreachable(stream, {
    ...(route.model ? { model: route.model } : {}),
    alternative: () => localWindowModels()[0]?.ref,
    ...(gatewayOnly ? { knownUnreachable: () => platformHealth.state() === "unreachable" } : {}),
  });
}
