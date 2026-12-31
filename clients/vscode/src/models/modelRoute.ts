/**
 * The {@link ModelRoute} contract — where one turn runs, and with which model — and the
 * error a refused route fails with. Pure data: resolving a route and choosing its
 * transport stay together in `modelRouting.ts` (the ONE router; `modelRouting.test.ts`
 * guards that no other module reaches for a transport).
 */

import { BrainRequestError } from "@seanhogg/builderforce-brain-embedded";
import {
  localRuntime,
  type LocalEndpoint,
  type ByoOrderQuery,
  type LocalFirstAccounts,
  type LocalRuntimeId,
  type LocalRuntimeProbe,
} from "@seanhogg/builderforce-local-inference";
import type { InferenceMode } from "@builderforce/local-first";
import type { EffectiveModelChoice } from "./modelState";

/** Where one turn will run, and with which model. */
export interface ModelRoute {
  /** The ref to send. Undefined means "let the gateway route". */
  model?: string;
  modelStrict?: boolean;
  /** Absent = let the gateway route by the account's `cloudOrder` (see `modelState`). */
  routingMode?: "auto" | "byo_pool";
  /**
   * Present when this turn is served by a runtime on THIS machine. Carrying the resolved
   * endpoint and bare model id (rather than re-parsing the ref downstream) is what keeps
   * the `local/<provider>/<model>` grammar knowledge in one module.
   */
  local?: { provider: LocalRuntimeId; model: string; endpoint: LocalEndpoint };
  /**
   * Present when an UNPINNED turn runs local-first: the on-device runtimes as probed for
   * this turn. Each call then tries a capable local model and falls over to the gateway
   * (see `createLocalFirstStream`). Mutually exclusive with `local` — a pin is a pin.
   */
  localFirst?: { probes: readonly LocalRuntimeProbe[] };
  /**
   * The person's inference mode for this turn (`inferenceModeSetting`). `local-only`
   * never reaches the gateway: the turn is served on this machine or fails
   * `no_local_model`, and it never needs an account.
   */
  inferenceMode?: InferenceMode;
  /**
   * Specific, on a provider only this machine can reach (registry `gatewayVendor` — Kimi
   * Code), whose credential could not be resolved. The gateway cannot serve that pick
   * either, so the turn fails with WHY (`routeStream`) instead of reaching a server
   * that answers `local_egress_required`.
   */
  unauthorized?: { provider: LocalRuntimeId; detail: string };
  /**
   * The pick cannot run here (the local engine loads no model of its family, or this machine's memory cannot hold it) and nothing else may
   * answer: Specific, and a reviewer's own pick in every mode. The turn fails with this typed code
   * ({@link refusedPickError}); `detail` is the localized reason.
   */
  refused?: { model: string; code: string; detail: string };
  /**
   * The pick cannot run on this machine and another model answers: Hybrid answers with Auto (not
   * authorized, not downloaded, or a model that cannot run here), Local only with another model
   * on this machine (a model that cannot run here only). Carried so `routeStream` tells the person through the same
   * fallback notice a failed pick gets, instead of other models answering unexplained.
   */
  pickUnavailable?: { model: string; detail: string };
  /**
   * The connected accounts this editor calls itself (Kimi), read per call with the call's
   * context (role, project, arc stage, agentic — Hybrid Auto, and "use my connected
   * accounts" — `byo_pool`, Hybrid or Specific), each placed in the tenant's order for it:
   * before the gateway when it leads it, after the gateway as its fallback when it trails
   * (`createHostModelStream`), with the tenant's funding order. Never set for Local only.
   */
  accounts?: (query: ByoOrderQuery) => Promise<LocalFirstAccounts>;
}

/** Who is asking for a route. */
export interface RouteRequest {
  /** A chat turn is about to run on the answer — the one caller that may start
   *  provisioning a local model (a panel opening or a workspace scan never does). */
  turn?: boolean;
  /** The model choice the caller already resolved (`modelState.resolveEffectiveModelChoice`): the run decides it ONCE and hands the same one to its request and its transport. Absent ⇒ resolved here. */
  choice?: EffectiveModelChoice;
  /** Route a reviewer directly to its own pick while respecting Local only. */
  exactModel?: boolean;
}

/** The typed error a turn on a {@link ModelRoute.refused} route fails with: `<code>: <detail>`, as the
 *  engines word theirs, so a saved error row is classified from its text too. */
export function refusedPickError({ code, detail }: NonNullable<ModelRoute["refused"]>): BrainRequestError {
  return new BrainRequestError(`${code}: ${detail}`, { status: 422, code });
}

/** The error a turn on an {@link ModelRoute.unauthorized} route fails with. */
export function unauthorizedError(unauthorized: NonNullable<ModelRoute["unauthorized"]>): Error {
  const label = localRuntime(unauthorized.provider).label;
  return new Error(
    `${label} could not be authorized on this machine, so this turn was not sent. ${unauthorized.detail} `
      + `Sign in again in ${label}, or connect it with "BuilderForce: Manage Model Provider Connections".`,
  );
}
