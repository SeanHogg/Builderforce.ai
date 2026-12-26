/**
 * What a synced chat message tells its account of the models that served it. A message's `metadata` (a JSON
 * string) records them in two places: an assistant row's `provenance`, and a step row (`kind: "step"`,
 * `stepRow.ts` in agent-loop) of the run's own telemetry: `llm.complete` with the model, the one asked for, the
 * gateway's `candidates` and `failovers`, and the steps that tell of a model swap, a fallback or a stop. Each ref in
 * them goes through the same check as a usage row's model (`modelRefForWorkspace.ts`), and the gateway trace is
 * dropped with a renamed model, since it leads back to it.
 *
 * The person's content is NOT rewritten: a message's text, tool arguments and results, titles and memory go up as
 * they are, even where they mention a model.
 *
 * A message is never held: a ref that cannot be decided goes up unnamed. The device keeps its own row
 * (`withOwnPayload`, `outgoingScreen.ts` in local-first), so nothing is lost here.
 */
import type { EntityDestination } from "@builderforce/local-first";
import { workspaceModelOwner } from "../models/workspaceModelOwner";
import { modelRefForWorkspace } from "./modelRefForWorkspace";

/** Every own-model spelling carries one of these words, so a message without them is not parsed. */
const MAY_NAME_MODEL = /tenant|evermind/i;

/** The steps of the run's own telemetry; every other step is a tool's, or carries what the person or the agent wrote. */
const TELEMETRY_STEP = /^(?:(?:llm|run|model)\.|agent\.stopped$)/;

/** An own-model ref inside a sentence or a list (`a > b`, `model:status kind, …`), and an engine's bare name for a tenant model in an error. */
const REF_IN_TEXT = new RegExp([
  String.raw`(?<![\w./\\-])(?:`,
  String.raw`local\/[\w-]+\/tenant(?:-|[. ]*[\/\\]+)[\w-]*`,
  String.raw`|tenant_model:[\w-]+`,
  String.raw`|project_evermind:\d+`,
  String.raw`|(?:(?:openrouter|direct)\/)?evermind[\/-][\w./-]*[\w-]`,
  String.raw`|(?<bare>tenant(?:[\/\\]+[\w-]+|-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))`,
  ")",
].join(""), "gi");

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

/** One row's screening: rewrites refs and remembers whether it renamed any. */
class RefScreen {
  renamed = false;
  constructor(private readonly destination: EntityDestination) {}

  ref(ref: string): string {
    const told = modelRefForWorkspace(ref, this.destination);
    if (told !== ref) this.renamed = true;
    return told;
  }

  /** A string of the telemetry: a ref by itself, or text with refs in it. */
  private text(text: string): string {
    if (!MAY_NAME_MODEL.test(text)) return text;
    if (!/\s/.test(text) && workspaceModelOwner(text) !== undefined) return this.ref(text);
    return text.replace(REF_IN_TEXT, (found: string, ...rest: unknown[]) => {
      const { bare } = rest.at(-1) as { bare?: string };
      if (bare === undefined) return this.ref(found);
      // Named as `bfi serve` names it: whose it is, is asked of the full ref.
      const full = `local/bfi-serve/${bare}`;
      return this.ref(full) === full ? found : "unknown";
    });
  }

  deep(value: unknown): unknown {
    if (typeof value === "string") return this.text(value);
    if (Array.isArray(value)) return value.map((item) => this.deep(item));
    return isObject(value) ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.deep(item)])) : value;
  }
}

const withoutTrace = ({ traceId: _traceId, ...rest }: Json): Json => rest;

function screenProvenance(provenance: Json, destination: EntityDestination): Json {
  const screen = new RefScreen(destination);
  const told: Json = { ...provenance };
  for (const key of ["model", "requestedModel"]) if (typeof told[key] === "string") told[key] = screen.ref(told[key]);
  return screen.renamed ? withoutTrace(told) : provenance;
}

function screenStep(step: Json, destination: EntityDestination): Json {
  const screen = new RefScreen(destination);
  const args = screen.deep(step.args);
  const result = screen.deep(step.result);
  return screen.renamed ? { ...step, args: isObject(args) ? withoutTrace(args) : args, result } : step;
}

/** `metadata` as `destination` may be told it; null when it may name a model and cannot be read. */
function screenMetadata(metadata: string, destination: EntityDestination): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(metadata);
  } catch {
    // Sent as it is it could name a model, and a throw would stop the queue at this row: it goes up without it.
    return null;
  }
  if (!isObject(parsed)) return metadata;
  let told = parsed;
  if (isObject(told.provenance)) {
    const provenance = screenProvenance(told.provenance, destination);
    if (provenance !== told.provenance) told = { ...told, provenance };
  }
  if (told.kind === "step" && told.category !== "tool" && typeof told.label === "string" && TELEMETRY_STEP.test(told.label)) {
    told = screenStep(told, destination);
  }
  return told === parsed ? metadata : JSON.stringify(told);
}

export function messageForWorkspace(payload: unknown, destination: EntityDestination): unknown {
  const message = (payload as { message?: unknown } | null)?.message;
  if (!isObject(message) || typeof message.metadata !== "string" || !MAY_NAME_MODEL.test(message.metadata)) return payload;
  const metadata = screenMetadata(message.metadata, destination);
  return metadata === message.metadata ? payload : { ...(payload as object), message: { ...message, metadata } };
}
