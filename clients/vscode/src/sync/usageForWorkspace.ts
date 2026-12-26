/**
 * What a chat's usage row tells the account it is synced to. A chat may have been served by a model
 * another workspace owns (a local pick outlives a workspace switch), and the ledger records the model
 * that served. The row's tokens and savings are the chat's and go up as they are; a model that is not
 * shown to be the destination's own is booked under its engine alone (`modelRefForWorkspace.ts`).
 *
 * The account's ledger keeps a usage row as it first got it, so a row whose model cannot be decided yet
 * waits (`outgoingScreen.ts` in local-first bounds the wait) rather than lose the name for good.
 */
import type { EntityDestination, OutgoingScreen } from "@builderforce/local-first";
import type { TenantModelOwner } from "@seanhogg/builderforce-local-inference";
import { hostLog } from "../host/hostLog";
import { isRefUndecided, modelRefForWorkspace } from "./modelRefForWorkspace";

const modelOf = (payload: unknown): string | undefined => {
  const model = (payload as { model?: unknown } | null)?.model;
  return typeof model === "string" ? model : undefined;
};

export function usageForWorkspace(
  payload: unknown,
  destination: EntityDestination,
  ownerOf?: (ref: string) => TenantModelOwner | undefined,
  inUse?: () => number | undefined,
): unknown {
  const model = modelOf(payload);
  if (model === undefined) return payload;
  const told = modelRefForWorkspace(model, destination, ownerOf, inUse);
  return told === model ? payload : { ...(payload as object), model: told };
}

/** The usage screen as the sync coordinator takes it: it holds what cannot be decided, and says so once. */
export const usageScreen: OutgoingScreen = Object.assign(
  (payload: unknown, destination: EntityDestination) => usageForWorkspace(payload, destination),
  {
    undecided: (payload: unknown, destination: EntityDestination) => {
      const model = modelOf(payload);
      return model !== undefined && isRefUndecided(model, destination);
    },
    onHold: (event: "held" | "gave_up") => hostLog(event === "held"
      ? "[chat sync] usage of a private model is waiting: this workspace's own models are not known yet"
      : "[chat sync] usage of a private model was sent without the model's name: this workspace's own models could not be read in time"),
  },
);
