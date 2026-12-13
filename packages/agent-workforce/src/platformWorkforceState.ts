/**
 * A workforce's cross-host state on the PLATFORM, assembled (AE-G093): the checkpoint store, the inbox, this start's identity,
 * the ownership claim, the stop on lost ownership, and the non-owner event producer. `startBrowserWorkforce` builds one of
 * these when the host is signed in and keeps checkpoints; everything about "who owns the workforce" lives here.
 *
 * IDENTITY IS SPLIT. `originHost` is the device's STABLE id (`hostIdentity.ts`): stamped on what it posts. `ownerHost` is a
 * per-START claim token `<originHost>/<random>`: the checkpoint's owner and the identity the platform checks on an inbox read or
 * advance, so two tabs on one device never share ownership.
 *
 * LAST STARTER WINS. The store claims the checkpoint on start (`WorkforceStore.claim`); a refused claim refuses the start. The
 * previous owner learns it lost at its next save (a 409) or its next inbox read or advance (a 409 `not_owner`): either way this
 * module stops the workforce, reports an error to the host, and the host becomes the workforce's PRODUCER.
 *
 * THE NON-OWNER PRODUCER. The owner never posts its own events; a host that lost ownership still has a UI that publishes on the
 * workforce's event surface (`workforce.publish`). Once lost, each such event is POSTed to the inbox (deliveryId = this start's
 * token + the event's id) instead of being dropped, and the owner consumes it. A start whose claim was refused has no workforce
 * to publish on (the start rejects), so it produces nothing.
 */
import type { FetchJson } from "./fetchJson.js";
import type { EventLog } from "./events.js";
import { platformCheckpointStore, WORKFORCE_OWNED_ELSEWHERE, type PlatformCheckpointStore } from "./platformCheckpointStore.js";
import { isNotOwner, platformInbox, type PlatformInbox } from "./platformInbox.js";
import { randomId } from "./randomId.js";

export interface PlatformWorkforceStateOptions {
  fetchJson: FetchJson;
  applicationId: string;
  environment: string;
  /** This device's stable id. */
  originHost: string;
  /** Something the person should hear (the host's `report`). */
  report(kind: "error" | "diagnostics", subject: string, text: string): void;
  /** Stop the workforce (late-bound: the workforce is built from this module's store). */
  stop(reason: string): void;
}

export interface PlatformWorkforceState {
  store: PlatformCheckpointStore;
  /** For the OWNER's reads and advances: a refused one (not the owner) stops the workforce. */
  inbox: PlatformInbox;
  /** This start's claim token. */
  ownerHost: string;
  /** Wire the non-owner producer to the workforce's event surface. */
  attach(workforce: { events: Pick<EventLog, "subscribe"> }): void;
}

export const LOST_REASON = "Another host owns this workforce.";

export function createPlatformWorkforceState(options: PlatformWorkforceStateOptions): PlatformWorkforceState {
  const { fetchJson, applicationId, environment, originHost } = options;
  const ownerHost = `${originHost}/${randomId("c")}`;
  const raw = platformInbox({ fetchJson, applicationId, environment, originHost, ownerHost });
  let producer = false;

  /** Ownership is gone: stop saving, stop the workforce, and (when nobody has said so yet) tell the host. */
  const lose = (announce: boolean): void => {
    if (producer) return;
    producer = true;
    store.surrender();
    if (announce) options.report("error", "agents", WORKFORCE_OWNED_ELSEWHERE);
    options.stop(LOST_REASON);
  };
  const store = platformCheckpointStore({
    fetchJson, applicationId, environment, ownerHost,
    onError: (message) => options.report("error", "agents", message),
    onLost: () => lose(false),
  });
  const surrenderOnNotOwner = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      if (isNotOwner(error)) lose(true);
      throw error; // reported by the bus as well: a refused read is still a failed read
    }
  };
  const inbox: PlatformInbox = {
    post: raw.post,
    read: (agentIds, limit) => surrenderOnNotOwner(() => raw.read(agentIds, limit)),
    advance: (agentId, seq) => surrenderOnNotOwner(() => raw.advance(agentId, seq)),
  };

  return {
    store,
    inbox,
    ownerHost,
    attach(workforce) {
      workforce.events.subscribe((event) => {
        if (!producer || event.type !== "message.sent" || event.from !== "host") return;
        raw.post({ deliveryId: `${ownerHost}:${event.eventId}`, fromAgent: event.from, event: event.event, summary: event.summary, payload: { depth: 1 } })
          .catch((error: unknown) => options.report("diagnostics", "agents", `Could not hand the event to the workforce's owner: ${error instanceof Error ? error.message : String(error)}`));
      });
    },
  };
}
