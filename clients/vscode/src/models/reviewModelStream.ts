/**
 * The REVIEW model's stream: a review pick resolves independently of the author's route, through
 * the ONE routing seam (`modelRouting.ts`: `resolveModelRoute`, `routeStream`, and its gateway
 * stream for the free-account retry). Kept beside, not inside, the seam: it only composes it.
 */

import type * as vscode from "vscode";
import { BrainRequestError, NO_LOCAL_MODEL, type BrainStreamFn } from "@seanhogg/builderforce-brain-embedded";
import { servedRef } from "@seanhogg/builderforce-local-inference";
import { getApiKey } from "../gateway/gateway";
import { refusedPickError } from "./modelRoute";
import { gatewayStreamForRoute, localOnly, resolveModelRoute, routeStream } from "./modelRouting";

/** A review pick resolves independently of the author's route. */
export async function streamReviewModel(
  secrets: vscode.SecretStorage,
  opts: Parameters<BrainStreamFn>[0],
  handlers?: Parameters<BrainStreamFn>[1],
): ReturnType<BrainStreamFn> {
  const route = await resolveModelRoute(secrets, {
    choice: { model: opts.model, modelStrict: true },
    exactModel: true,
  });
  opts.signal?.throwIfAborted();
  // Why the pick was refused comes before "no model on this device": in Local only it is neither.
  if (route.refused) throw refusedPickError(route.refused);
  if (localOnly(route) && !route.local) throw new Error(NO_LOCAL_MODEL);
  const apiKey = await getApiKey(secrets);
  try {
    return await routeStream(route, apiKey)(opts, handlers);
  } catch (error) {
    if (!(error instanceof BrainRequestError) || error.code !== "strict_pin_not_allowed") throw error;
    const cloud = gatewayStreamForRoute(route, apiKey);
    if (!cloud) throw error;
    opts.signal?.throwIfAborted();
    // Free gateway accounts can use a preferred model with ordinary pool routing.
    // A substituted model must identify itself before its verdict can be considered.
    const result = await cloud({ ...opts, modelStrict: false }, handlers);
    if (!servedRef(result)) throw new Error("The reviewer response did not identify the serving model.");
    return result;
  }
}
