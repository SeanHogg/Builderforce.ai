/**
 * The composer commands' catalogue (PRD 31 §W11): `/starter-kit`, `/manifest`, `/launch`, `/scan`, `/loc`, injected into
 * brain-embedded's registry (`/help` is built in). Pure: the host passes what it knows about its workspace, and every
 * host (the VS Code extension, the web page) builds the SAME entries, marking those it cannot run `unavailable`.
 *
 * The kits and extras come from the `ide-templates` part registry (`listKitOptions`) — never a second list — so a part
 * added there is offered here and in `/help` with no edit.
 */
import type { ComposerAccountLabels } from "./labels";
import type {
  ComposerCommand,
  ComposerCommandAvailability,
  ComposerCommandChoice,
} from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { listKitOptions, listStarterKits } from "@builderforce/ide-templates/kits";

export const STARTER_KIT_COMMAND_ID = "starter-kit";
export const MANIFEST_COMMAND_ID = "manifest";
export const LAUNCH_COMMAND_ID = "launch";
export const SCAN_COMMAND_ID = "scan";
export const SCAN_FIX_COMMAND_ID = "scan-fix";
/** `/loc [path]`: measure the code deterministically (`loc.ts`). */
export const LOC_COMMAND_ID = "loc";
/** `/assign <agent>`, or just "Assign <agent>": give an agent a job in the open session. */
export const ASSIGN_COMMAND_ID = "assign";
export const MANIFEST_INIT_ACTION = "init";
/** `/manifest move`: move a legacy root manifest into `.builderforce/` (`manifestMove.ts`). */
export const MANIFEST_MOVE_ACTION = "move";
export const LAUNCH_STOP = "stop";
export const LAUNCH_TRUST = "trust";
/** `/launch external`: open the launcher in the system browser instead of VS Code's integrated browser. */
export const LAUNCH_EXTERNAL = "external";
/** `/launch`'s subcommands. They always mean the subcommand: an environment of the same name is never offered or run. */
export const LAUNCH_SUBCOMMANDS: ReadonlySet<string> = new Set([LAUNCH_EXTERNAL, LAUNCH_STOP, LAUNCH_TRUST]);

export interface ComposerCommandContext {
  /** A workspace folder is open. Every command here works on one. */
  hasWorkspace: boolean;
  account?: ComposerAccountLabels & { signedIn: boolean };
  /** Why not, in the person's language (shown disabled with this reason, never hidden). */
  noWorkspaceReason: string;
  /**
   * `/launch`'s environment choices: those the open folders' manifests
   * (`.builderforce/builderforce.json`, else a legacy root file) declare, when readable
   * (several folders ⇒ each labelled with the folders declaring it).
   */
  environments?: readonly ComposerCommandChoice[];
  /** The label of `/manifest`'s `move` choice. */
  manifestMoveLabel: string;
  /** Why `/launch` cannot run in this host even with a folder open (a remote extension host). */
  launchUnavailableReason?: string;
  /** The label of the `stop` choice. */
  stopLabel: string;
  /**
   * The label of the `trust` choice (trust the launcher's local certificate again). Omitted ⇒ this host has no
   * launcher certificate to trust: no `trust` choice, and the syntax omits it.
   */
  trustLabel?: string;
  /** The label of the `external` choice (open the launcher in the system browser). */
  externalLabel: string;
  /** The agents `/assign` takes, by name. Absent ⇒ this host has no session to assign one to: no `/assign`. */
  agents?: readonly ComposerCommandChoice[];
  /**
   * Commands this host cannot run, by command id → the reason in the person's language. Such a command is listed
   * `{ ok: false, reason }` (disabled with its reason, never hidden); it wins over the workspace availability.
   */
  unavailable?: Readonly<Record<string, string>>;
  /** Of those, the ids whose choices are still being read: a line for one waits until they are known. */
  settling?: readonly string[];
}

/** Every kit `/starter-kit` accepts: the agent kits first, then the named kits, every frontend × backend pair, then each frontend alone. */
export function starterKitChoices(): Array<ComposerCommandChoice & { category?: "agents" }> {
  return listStarterKits();
}

/** The extras `--with` accepts. */
export function starterKitExtraChoices(): ComposerCommandChoice[] {
  return listKitOptions().extras.map((extra) => ({ value: extra.id, label: extra.label }));
}

/** `/assign`, for the agents a session can give a job to. */
export function assignCommand(agents: readonly ComposerCommandChoice[], availability: ComposerCommandAvailability): ComposerCommand {
  return {
    id: ASSIGN_COMMAND_ID,
    syntax: "/assign <agent>",
    args: [{ name: "agent", required: true, rest: true, choices: [...agents] }],
    example: `/assign ${agents.find((agent) => !agent.hidden)?.value ?? "CMO"}`,
    availability,
    spoken: true,
  };
}

export function buildComposerCommands(context: ComposerCommandContext): ComposerCommand[] {
  const availability: ComposerCommandAvailability = context.hasWorkspace
    ? { ok: true }
    : { ok: false, reason: context.noWorkspaceReason };
  const launchAvailability: ComposerCommandAvailability = availability.ok && context.launchUnavailableReason !== undefined
    ? { ok: false, reason: context.launchUnavailableReason }
    : availability;
  // A command the host marked unavailable is listed disabled with its reason (never hidden); that wins over the workspace answer.
  const availabilityOf = (id: string, base: ComposerCommandAvailability): ComposerCommandAvailability => {
    const reason = context.unavailable?.[id];
    if (reason === undefined) return base;
    return { ok: false, reason, ...(context.settling?.includes(id) ? { settling: true as const } : {}) };
  };
  const kits = starterKitChoices();
  const extras = starterKitExtraChoices();
  // An environment named like a subcommand is that subcommand (`launch.ts`): never listed twice.
  const environments = (context.environments ?? []).filter((choice) => !LAUNCH_SUBCOMMANDS.has(choice.value));
  // The example is an app kit: the agent kits are listed first, and a `--with` extra needs a backend.
  const exampleKit = kits.find((kit) => kit.category !== "agents")?.value ?? "react-node";
  const exampleExtra = extras[0]?.value;
  const account = context.account;
  const accountCommands: ComposerCommand[] = account ? ["login", "logout"].map(id => ({
    id, syntax: `/${id}`, example: `/${id}`, args: [],
    availability: (id === "login") !== account.signedIn ? { ok: true }
      : { ok: false, reason: account.signedIn ? account.signedInLabel : account.signedOutLabel },
  })) : [];
  const sessionCommands = context.agents ? [assignCommand(context.agents, availabilityOf(ASSIGN_COMMAND_ID, { ok: true }))] : [];
  return [
    ...accountCommands,
    ...sessionCommands,
    {
      id: STARTER_KIT_COMMAND_ID,
      syntax: "/starter-kit <kit> [--with <extra,...>]",
      args: [{ name: "kit", required: true, choices: kits }],
      flags: [{ name: "with", multiple: true, choices: extras }],
      example: exampleExtra ? `/starter-kit ${exampleKit} --with ${exampleExtra}` : `/starter-kit ${exampleKit}`,
      availability: availabilityOf(STARTER_KIT_COMMAND_ID, availability),
    },
    {
      id: MANIFEST_COMMAND_ID,
      syntax: "/manifest init | move",
      args: [{
        name: "action",
        required: true,
        choices: [{ value: MANIFEST_INIT_ACTION }, { value: MANIFEST_MOVE_ACTION, label: context.manifestMoveLabel }],
      }],
      example: "/manifest init",
      availability: availabilityOf(MANIFEST_COMMAND_ID, availability),
    },
    {
      id: LAUNCH_COMMAND_ID,
      syntax: context.trustLabel === undefined
        ? "/launch [environment | <file or folder path> | external | stop] [<path>]"
        : "/launch [environment | <file or folder path> | external | stop | trust] [<path>]",
      args: [{
        name: "environment",
        required: false,
        // The choices are suggestions: a path (quoted when it has spaces) is also accepted (`launchTarget.ts`).
        open: true,
        openHint: "commandOpenPath",
        // With no readable manifest any environment name is passed through to the launcher, which names a bad one.
        ...(environments.length > 0
          ? {
              choices: [
                ...environments,
                { value: LAUNCH_EXTERNAL, label: context.externalLabel },
                { value: LAUNCH_STOP, label: context.stopLabel },
                ...(context.trustLabel === undefined ? [] : [{ value: LAUNCH_TRUST, label: context.trustLabel }]),
              ],
            }
          : {}),
      }, {
        // `/launch stop <path>`: the subcommands take the page or folder they act on (`launch.ts`).
        name: "target",
        required: false,
      }],
      example: environments[0] ? `/launch ${environments[0].value}` : "/launch",
      availability: availabilityOf(LAUNCH_COMMAND_ID, launchAvailability),
    },
    {
      id: SCAN_COMMAND_ID,
      syntax: "/scan [--scope scope] [--rules ids] [--paths paths]",
      args: [],
      flags: [{ name: "scope" }, { name: "rules", multiple: true }, { name: "paths", multiple: true }],
      example: "/scan --rules sync-io --paths src",
      availability: availabilityOf(SCAN_COMMAND_ID, availability),
    },
    {
      id: SCAN_FIX_COMMAND_ID, syntax: "/scan-fix", args: [], example: "/scan-fix",
      availability: availabilityOf(SCAN_FIX_COMMAND_ID, availability),
    },
    {
      id: LOC_COMMAND_ID,
      syntax: "/loc [path]",
      args: [{ name: "path", required: false }],
      example: "/loc api/src",
      availability: availabilityOf(LOC_COMMAND_ID, availability),
    },
    {
      id: "improve",
      syntax: "/improve <scope>",
      args: [{ name: "scope", required: true }],
      example: "/improve src/search.ts",
      availability: availabilityOf("improve", availability),
    },
  ];
}
