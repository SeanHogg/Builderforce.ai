/**
 * A turn on a GATEWAY model while BuilderForce cannot be reached.
 *
 * A model the editor calls itself (a `local/...` pick, an on-device runtime, a connected account) never
 * touches the gateway and so needs none of this. A model served THROUGH the gateway cannot run offline;
 * what the person gets then must say so and name something that does work, not a raw `fetch failed`.
 * One decision, here: `failGatewayWhenUnreachable` wraps the run's stream.
 */

import * as vscode from "vscode";
import type { BrainStreamFn } from "@seanhogg/builderforce-brain-embedded";
import { readFailureKind } from "../platform/policyReadFailure";

export interface GatewayOfflineDeps {
  /** The model the turn asked for, when the call itself names none. */
  model?: string;
  /** A model that works without BuilderForce, to name in the message (undefined when none is configured). */
  alternative(): string | undefined;
  /** The platform is already known to be unreachable: fail before the call instead of after its timeout. */
  knownUnreachable?(): boolean;
}

/** The turn's failure: BuilderForce cannot be reached, the chosen model needs it, and what to pick instead. */
export function gatewayOfflineError(model: string | undefined, alternative: string | undefined, cause?: unknown): Error {
  const subject = model ?? vscode.l10n.t("automatic model routing");
  const message = alternative
    ? vscode.l10n.t("BuilderForce can't be reached, so {0} can't run right now. Pick a model that works without BuilderForce, such as {1}.", subject, alternative)
    : vscode.l10n.t("BuilderForce can't be reached, so {0} can't run right now. Pick a model that works without BuilderForce: one that runs on this machine, or one from your own connected account.", subject);
  return new Error(message, cause === undefined ? undefined : { cause });
}

/**
 * `stream`, except that an UNREACHABLE failure (`readFailureKind`) of a call that needed BuilderForce becomes
 * {@link gatewayOfflineError}. Anything else (a refusal, a model error) passes through untouched.
 */
export function failGatewayWhenUnreachable(stream: BrainStreamFn, deps: GatewayOfflineDeps): BrainStreamFn {
  return async (opts, handlers) => {
    const model = opts.model ?? deps.model;
    if (deps.knownUnreachable?.()) throw gatewayOfflineError(model, deps.alternative());
    try {
      return await stream(opts, handlers);
    } catch (error) {
      if (readFailureKind(error) === "unreachable") throw gatewayOfflineError(model, deps.alternative(), error);
      throw error;
    }
  };
}
