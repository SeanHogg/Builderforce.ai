/**
 * The COMPOSER COMMAND contract — what a person may type after `/` in a composer
 * (`/starter-kit angular-node --with postgres`, `/manifest init`, `/help`).
 *
 * Not to be confused with the model's tools in `BrainActionsContext` ("actions"): a
 * composer command is typed by the PERSON, parsed deterministically, and never reaches
 * a model. Pure data, no React, no DOM — the VS Code extension HOST, the VS Code
 * webview and the web composer all read the same registry.
 *
 * The registry holds ids and syntax only. Every sentence a person reads (a command's
 * description, a problem's wording) comes from the host's localized labels.
 */
/** One allowed value of an argument or flag. `value` is the stable id; `label` is display text. */
interface ComposerCommandChoice {
    value: string;
    label?: string;
}
/** A positional argument, in order. A `multiple` one must be last and takes every remaining value. */
interface ComposerCommandArg {
    name: string;
    required: boolean;
    /** When set, a value must be one of these (matched case-insensitively, returned canonical). */
    choices?: ComposerCommandChoice[];
    /**
     * With `choices`: they are suggestions, not a closed list. A value matching one is still
     * returned canonical; any other value passes through as typed (a path beside environment names).
     */
    open?: boolean;
    /**
     * With `open`: the KEY of the label that says what else is accepted (`commandOpenPath`: "or a file or folder
     * path"). Absent, or a key the host has no label for: the generic "or another value".
     */
    openHint?: string;
    /** Comma-separated and/or space-separated values collected into a list. */
    multiple?: boolean;
}
/** A `--name value` / `--name=v1,v2` option. */
interface ComposerCommandFlag {
    name: string;
    required?: boolean;
    choices?: ComposerCommandChoice[];
    /** Comma-separated values, and repeats, collect into a list. */
    multiple?: boolean;
}
/** Whether the current host / plan can run a command. Unavailable ⇒ shown disabled with the reason, never hidden. */
type ComposerCommandAvailability = {
    ok: true;
} | {
    ok: false;
    reason: string;
};
interface ComposerCommand {
    /** Lowercase `[a-z][a-z-]*` — what follows the `/`. */
    id: string;
    /** Typed syntax shown in help, e.g. `/starter-kit <kit> [--with <extra,...>]`. */
    syntax: string;
    args: ComposerCommandArg[];
    flags?: ComposerCommandFlag[];
    /** A complete, runnable example, e.g. `/starter-kit angular-node --with postgres`. */
    example: string;
    /** Omitted ⇒ available. */
    availability?: ComposerCommandAvailability;
}
/** The host's localized text for the registry. `describe(id)` is the one-line description of a command. */
interface ComposerCommandLabels {
    describe: (id: string) => string;
}
/** Why a typed command does not parse. Structured so the host words it in the person's language. */
type ComposerCommandProblem = {
    code: 'missing-arg';
    name: string;
} | {
    code: 'missing-flag';
    name: string;
} | {
    code: 'missing-value';
    name: string;
} | {
    code: 'bad-choice';
    name: string;
    value: string;
    choices: string[];
} | {
    code: 'unknown-flag';
    name: string;
} | {
    code: 'duplicate-flag';
    name: string;
} | {
    code: 'extra-arg';
    value: string;
};
/** What a composer's input is. Only `command` runs a command; `message` / `escaped` go to the chat as usual. */
type ComposerInput = {
    kind: 'message';
} | {
    kind: 'escaped';
    text: string;
} | {
    kind: 'command';
    id: string;
    args: Record<string, string | string[]>;
    raw: string;
} | {
    kind: 'invalid';
    id: string;
    problems: ComposerCommandProblem[];
} | {
    kind: 'unavailable';
    id: string;
    reason: string;
} | {
    kind: 'unknown';
    name: string;
};
/** One rendered `/help` entry — everything a host needs to draw it, no wording left to invent. */
interface ComposerHelpEntry {
    id: string;
    syntax: string;
    description: string;
    args: ComposerCommandArg[];
    flags: ComposerCommandFlag[];
    example: string;
    availability: ComposerCommandAvailability;
    /** No required argument or flag — choosing it can run `/<id>` straight away. */
    runnable: boolean;
    /** What to put in the composer when the entry needs arguments: `/<id> `. */
    insertText: string;
}
/** The `/help` model. `unknown` is set when it answers a command that does not exist ("no such command"). */
interface ComposerHelpModel {
    entries: ComposerHelpEntry[];
    unknown?: string;
}
interface ComposerCommandRegistry {
    /** Every command, the built-in `help` first. */
    list(): readonly ComposerCommand[];
    get(id: string): ComposerCommand | undefined;
    /** No id ⇒ every entry. A registered id ⇒ that entry alone. An unregistered id ⇒ {@link helpForUnknown}. */
    help(id?: string): ComposerHelpModel;
    /** "No such command" + the full list. */
    helpForUnknown(name: string): ComposerHelpModel;
}

/**
 * The deterministic composer command parser (make.md §4 W11, Rev 2 item 10). It never
 * calls a model: a typed command either parses into a registered command, or it is
 * answered as invalid / unavailable / unknown — it never falls through to the chat.
 *
 * - A command is ONLY `^/[a-z][a-z-]*(\s|$)`: `/api/users returns 500` and `/Help` are
 *   ordinary messages.
 * - `//…` escapes a leading slash: the message is sent with one slash removed.
 * - A lone `/` is a message here — the `/` menu owns it (its keyboard selection wins).
 * - After the name: positional arguments, then `--flag value` or `--flag=v1,v2`.
 */

/**
 * The command name a composer line addresses (`/launch x` → `launch`), or undefined when it is not
 * command-shaped (`/api/users returns 500`, the `//` escape, prose). This is the ONE grammar:
 * `parseComposerInput` classifies with it, and a surface that must know BEFORE the host answers (to show the
 * line as a command at once) asks it too, so the two can never disagree.
 */
declare function composerCommandName(text: string): string | undefined;
/** Classify a composer's input. Deterministic; never calls a model. */
declare function parseComposerInput(text: string, registry: Pick<ComposerCommandRegistry, 'get'>): ComposerInput;
/** English wording for a problem — the default a host overrides with its own catalog. */
declare function describeComposerProblem(problem: ComposerCommandProblem): string;

/**
 * The composer command registry: the host's entries plus the built-in `/help`, and the
 * `/help` MODEL rendered from them. Help is never hand-written copy — an entry added to
 * the registry appears in `/help` with no other edit (make.md §4 W11).
 *
 * Hosts inject the entries (the starter-kit entry is built by the host from
 * `ide-templates`, which a published package may not import).
 */

declare const HELP_COMMAND_ID = "help";
/**
 * Build the registry. Throws on a malformed id, a duplicate id, or an entry that claims
 * the reserved `help` — each a host programming error, caught by its own tests.
 */
declare function createComposerCommandRegistry(entries: ComposerCommand[], labels: ComposerCommandLabels): ComposerCommandRegistry;

/**
 * What a composer command answers in the chat (PRD 31 §W11, "Local launch from the VSIX").
 *
 * Pure types, no `vscode`: the host (the extension host, or the web page) builds a reply and the surface renders it
 * as a HOST message beside the transcript — never a model turn. Shared by every host and surface
 * (VS Code's `bridgeProtocol.ts` carries these shapes across its bridge).
 */

/** A follow-up the reply offers: running another composer command (e.g. `/launch external` to open the system browser). */
interface ComposerReplyAction {
    label: string;
    /** The command line to run, exactly as if typed (`/launch`). */
    command: string;
}
type ComposerReply = 
/** `/help`, an unknown command, or a typo's syntax: the registry's help model, rendered as a list. */
{
    kind: "help";
    help: ComposerHelpModel;
    lines?: string[];
}
/**
 * A command's outcome or refusal, already worded in the person's language. `refusal: "unavailable"` marks the
 * registry's "cannot run here" answer (the command never ran), so a diagnostics report can tell it from a failure.
 */
 | {
    kind: "text";
    tone: "info" | "error";
    lines: string[];
    link?: string;
    actions?: ComposerReplyAction[];
    refusal?: "unavailable";
};
/**
 * True when `value` has the shape of a {@link ComposerReply} a surface can draw without throwing. A stored reply crosses a
 * trust boundary (a board's timeline is shared and the server only keeps a reply's allow-listed shape), so every surface that
 * renders one from storage checks it here — ONE owner of the shape, beside the type.
 */
declare function isComposerReply(value: unknown): value is ComposerReply;
/**
 * The reply a surface draws for a stored row: the stored reply when it is well formed (a `help` reply that was stored without
 * its model — the server drops it — is completed from the live registry's `help`), else null so the caller falls back to the
 * row's `content` ({@link replyFromContent}).
 */
declare function storedComposerReply(stored: unknown, liveHelp?: ComposerHelpModel): ComposerReply | null;
/** A plain-text reply from a row's `content` (its lines): what a malformed or absent stored reply falls back to. */
declare function replyFromContent(content: string): ComposerReply;
/** What a composer line comes to once the host has answered it (in the host; never on the wire). */
type ComposerOutcome = {
    handled: false;
    text?: string;
} | {
    handled: true;
    reply: ComposerReply;
};
/**
 * The host's IMMEDIATE answer to `composer.input`: not a command (send it to the chat as usual), or
 * an acknowledged job whose reply follows as a `ComposerReplyFrame` carrying the same `jobId` — a
 * command may wait on the person (a trust question, a folder pick), so no request is held open for it.
 */
type ComposerInputResult = {
    handled: false;
    text?: string;
} | {
    handled: true;
    jobId: string;
};
/** The body of the pushed reply for a job (`COMPOSER_REPLY_FRAME`). */
interface ComposerJobReply {
    jobId: string;
    /** The live reply (a launch's link keeps its token here; the stored row never has it). */
    reply: ComposerReply;
    /** The host wrote the reply as a row of the chat. False ⇒ the surface must show `reply` itself. */
    recorded: boolean;
}
/** What the webview receives with `init` to draw the `/` menu's Actions tab. */
interface ComposerCommandsInit {
    help: ComposerHelpModel;
}

/**
 * What the dispatch hands an executor besides the arguments. Optional everywhere: an executor that ignores it (every
 * one the VS Code host registers) compiles and runs unchanged.
 */
interface ComposerExecutionContext {
    /** Aborted when the surface that ran the command goes away (the web composer unmounts). Absent ⇒ never cancelled. */
    signal?: AbortSignal;
}
/** Runs one parsed command. `args` are the parser's canonical values. */
type ComposerCommandExecutor = (args: Record<string, string | string[]>, context?: ComposerExecutionContext) => Promise<ComposerReply>;
/**
 * One executor per value of a command's `action` argument (`/manifest init | move`). The parser
 * has already refused any value not in the command's choices, so a missing executor is a host
 * wiring error: it throws, and `handleComposerInput` reports it.
 */
declare function actionExecutor(actions: Readonly<Record<string, ComposerCommandExecutor>>): ComposerCommandExecutor;
/**
 * Thrown by an executor whose owner left between the registry being built and the line running (a page that
 * registered a command unmounted). It carries no wording of its own: the dispatch answers it like a command this host
 * does not have, in the host's own language (`helpForUnknown`), so no English literal reaches a person.
 */
declare class ComposerCommandGoneError extends Error {
    readonly id: string;
    constructor(id: string);
}
/** The sentences a dispatch itself words (everything else a command says, it words itself). */
interface ComposerDispatchText {
    /** `/x` cannot run here, and why. */
    unavailable(id: string, reason: string): string;
    /** Heads the problems of a command that did not parse. */
    invalid(id: string): string;
    problem(problem: ComposerCommandProblem): string;
    /** A command threw. */
    failed(id: string, message: string): string;
}
interface ComposerDispatchDeps {
    registry: ComposerCommandRegistry;
    text: ComposerDispatchText;
    /** By command id. A registered command with no executor is a host wiring error, answered as a failure. */
    executors: Readonly<Record<string, ComposerCommandExecutor>>;
    /**
     * Words a throw this host knows (VS Code: a write the containment check refused). Undefined ⇒ the generic
     * `text.failed` reply.
     */
    mapError?: (error: unknown, id: string) => ComposerReply | undefined;
    /** Read when a command starts; handed to its executor as `context.signal`. */
    signal?: () => AbortSignal | undefined;
}
/** A line the registry says is a command (or a typo of one): everything `parseComposerInput` answers except "not a command". */
type ComposerCommandInput = Exclude<ComposerInput, {
    kind: "message" | "escaped";
}>;
/** What a line is, before anything runs: ordinary text for the chat (an escaped `//…` with its one slash removed), or a command to answer. */
type ComposerLine = {
    handled: false;
    text?: string;
} | {
    handled: true;
    input: ComposerCommandInput;
};
/** The ONE parse step: registry only, no execution. `handleComposerInput` and the host's acknowledged job both start here. */
declare function classifyComposerLine(text: string, registry: Pick<ComposerCommandRegistry, "get">): ComposerLine;
/** Answer a classified command: run, refuse or explain it. A throw from an executor is reported in the reply, never swallowed. */
declare function replyToComposerLine(input: ComposerCommandInput, deps: ComposerDispatchDeps): Promise<ComposerReply>;
declare function handleComposerInput(text: string, deps: ComposerDispatchDeps): Promise<ComposerOutcome>;

/** The reply as it may be stored: a link loses its fragment (`https://127.0.0.1:1/#token=…` → `https://127.0.0.1:1/`). */
declare function persistableReply(reply: ComposerReply): ComposerReply;
/** The reply as plain text — the row's `content`, what a copy, a search, an older build or the account's copy reads. */
declare function replyText(reply: ComposerReply): string;
/** A message row as `persistence.sendMessages` takes it. */
interface ReplyRow {
    role: "assistant";
    content: string;
    metadata: string;
    eventKey: string;
}
/** The row that records `reply` as the answer to job `jobId` — token-free, idempotent under its event key. */
declare function replyRowOf(jobId: string, reply: ComposerReply): ReplyRow;

/**
 * A composer command is an ACKNOWLEDGED JOB (PRD 31 §W11): `composer.input` answers at once with
 * whether the line is a command and, when it is, the job's id; the command then runs for as long as it
 * needs (a modal trust question, a folder pick, a launcher start). When it settles the HOST records its
 * reply as a row of the chat the line was typed in (`replyRow.ts`) — so the reply lands in the history
 * even when the panel that asked has been closed or reloaded — and then pushes a `composer.reply`
 * frame so a live panel can show it (with the launcher's full link, which the stored row never has).
 * Nothing waits on the bridge's request timeout.
 *
 * Never silent: a command that throws, or a line the registry could not even be read for, is answered
 * with an error reply, recorded and pushed like any other.
 */

/** `begin`'s answer: text for the chat, or a command whose reply is still being produced. */
type ComposerStarted = {
    handled: false;
    text?: string;
} | {
    handled: true;
    reply: Promise<ComposerReply>;
};
/** What a host answers when asked to begin a composer line (the registry is read here; never a model). */
interface ComposerJobStarter {
    begin(text: string): Promise<ComposerStarted>;
}
/** What `composer.input` carries: the line, and — from the chat surface — where to record the reply and under which id. */
interface ComposerJobRequest {
    line: string;
    /** The chat the line was recorded in; absent ⇒ the reply is pushed but not recorded (an IDE caller). */
    chatId?: number;
    /** The id the surface minted for this run: it links the input row, the reply row and the "running…" state. */
    jobId?: string;
}
interface ComposerJobPorts {
    host: ComposerJobStarter;
    /** Push a finished job's reply to the webview that asked. */
    post: (frame: ComposerJobReply) => void;
    /** Append the reply row to the chat (the local store). Absent ⇒ replies are pushed only. */
    record?: (chatId: number, row: ReplyRow) => Promise<unknown>;
    /** A fresh job id when the request carried none (default: a random UUID). */
    newJobId?: () => string;
    /** Where a failure that is not the reply's own is reported (the output channel). */
    report?: (line: string) => void;
}
/** Acknowledge a composer line now; run it, record its reply and push it later. */
declare function startComposerJob(request: ComposerJobRequest, ports: ComposerJobPorts): Promise<ComposerInputResult>;

/**
 * The seam between a composer surface (`useComposerCommands` in brain-ui) and whatever runs the commands:
 * the VS Code extension host over its bridge, or the web page's in-page host (`localHost.ts`). Both answer a
 * composer line the same way — acknowledge now with a job id, push the reply when the command settles.
 */

interface ComposerCommandHostPort {
    /**
     * Ask the host about a composer line. Resolves with its IMMEDIATE answer (not a command, or an acknowledged job);
     * rejects when the host refused the request (no host, bridge error).
     */
    input(req: {
        text: string;
        chatId?: number;
        jobId?: string;
    }): Promise<ComposerInputResult>;
    /** Subscribe to the replies of acknowledged jobs; answers the unsubscribe. */
    onReply(listener: (frame: ComposerJobReply) => void): () => void;
}

/**
 * An IN-PAGE composer command host: the same pipeline the VS Code extension host runs (line → classify → acknowledge
 * as a job → the command runs → its reply row is recorded → the reply is pushed to listeners), without a process
 * boundary. The web composer uses it so `/starter-kit`, `/launch`… behave exactly as they do in the editor.
 *
 * The registry and the executors are read per line (a workspace opens, a page registers its commands), never captured.
 */

interface LocalComposerHostOptions {
    registry: () => ComposerCommandRegistry;
    executors: () => Readonly<Record<string, ComposerCommandExecutor>>;
    text: ComposerDispatchText;
    /** Append the reply row to the chat the line was typed in. */
    record: (chatId: number, row: ReplyRow) => Promise<unknown>;
    mapError?: ComposerDispatchDeps['mapError'];
    /**
     * The surface's lifetime, read per line and handed to every executor as `context.signal`. The command row has no
     * cancel control, so a running command is cancelled only when this aborts (the surface unmounts).
     */
    signal?: () => AbortSignal | undefined;
    newJobId?: () => string;
    /** Where a failure that is not the reply's own is reported (the console, a diagnostics channel). */
    report?: (line: string) => void;
}
declare function createLocalComposerHost(opts: LocalComposerHostOptions): ComposerCommandHostPort;

/**
 * What this panel knows about composer command runs IT started (`runLine.ts`); everything that
 * outlives the panel is a chat row, not this.
 *
 * - `pending`: runs the host has not answered — the transcript row shows "running…" for them. A panel
 *   that reloaded mid-command has no pending runs, so an input row with no reply row after it reads as
 *   INTERRUPTED rather than running forever.
 * - `answered` + `live`: runs whose reply frame arrived, and that reply as the host pushed it. The live
 *   reply keeps the launcher's full link (token included) for this session; the stored row never has it.
 *
 * A tiny external store (`subscribe` / `snapshot`) for `useSyncExternalStore`.
 */

interface CommandRunsState {
    readonly pending: ReadonlySet<string>;
    readonly answered: ReadonlySet<string>;
    readonly live: ReadonlyMap<string, ComposerReply>;
}
declare class CommandRuns {
    private state;
    private readonly listeners;
    /** A run was started: its line is being recorded and the host asked. */
    start(runId: string): void;
    /** The run will get no reply from this panel's host (refused, or not a command after all). */
    abandon(runId: string): void;
    /** The host pushed the run's reply. */
    settle(runId: string, reply: ComposerReply): void;
    /** `useSyncExternalStore`'s subscribe. */
    readonly subscribe: (listener: () => void) => (() => void);
    /** `useSyncExternalStore`'s snapshot: a new object whenever a run changes. */
    readonly snapshot: () => CommandRunsState;
    private set;
}
/** What a command's input row shows, from what is known about its run. */
type CommandRunStatus = 'done' | 'running' | 'interrupted';
/**
 * `persistedAnswered` is the job ids that have a reply ROW in the loaded transcript (what a reload sees).
 * Neither answered nor pending ⇒ the panel that started it, or the host, went away before the reply: interrupted.
 */
declare function commandRunStatus(runId: string, state: CommandRunsState, persistedAnswered: ReadonlySet<string>): CommandRunStatus;

/** A message row as `persistence.sendMessages` takes it. */
interface CommandRow {
    role: 'user';
    content: string;
    metadata: string;
    eventKey: string;
}
interface CommandRunPorts {
    /** Append rows to the command's chat (creating the chat first when this is a draft); answers that chat's id. */
    record: (rows: CommandRow[]) => Promise<number>;
    /** `composer.input`: the host's immediate answer. Rejects when the host refused the request (no host, bridge error). */
    ask: (request: {
        text: string;
        chatId: number;
        jobId: string;
    }) => Promise<ComposerInputResult>;
    runs: Pick<CommandRuns, 'start' | 'abandon'>;
    /** A fresh id for this run: it links the input row, the reply row and the "running…" state. */
    newRunId: () => string;
}
type CommandRunResult = 
/** The line is recorded and the host took it: its reply row and frame follow, whenever the command settles. */
{
    kind: 'started';
}
/** The line could not be recorded in the chat, so the host was not asked. */
 | {
    kind: 'unrecorded';
    error: string;
}
/** The host never took the line (no host, bridge error): nothing will answer it. */
 | {
    kind: 'refused';
    error: string;
}
/**
 * The host says it is not a command. The panel decides with the SAME grammar (`composerCommandName`), so this is
 * only a host that disagrees; the row stays and the caller gives the line back rather than sending a second turn.
 */
 | {
    kind: 'notCommand';
    text?: string;
};
/**
 * Lines whose request the host refused, by the line: the input row is already in the chat (a message row cannot be
 * withdrawn through the persistence port), so a RETRY of the same line re-asks the host under that row's id instead
 * of recording a second row. One per panel.
 */
type RefusedRuns = Map<string, {
    runId: string;
    chatId: number;
}>;
declare function runCommandLine(line: string, ports: CommandRunPorts, refused?: RefusedRuns): Promise<CommandRunResult>;

/**
 * A line the registry will answer (a command, a typo of one, or `/help`): it is recorded and run, never sent to a
 * model. Decided by brain-embedded's OWN grammar (`composerCommandName`, the first step of `parseComposerInput` that
 * the host's `classifyComposerLine` runs), so the panel and the host cannot disagree and no line is recorded as a
 * command that the host then calls a message.
 */
declare function isCommandLine(text: string): boolean;
/** Only these lines can be commands; anything else goes straight through the turn door. */
declare function mayBeComposerCommand(text: string): boolean;
interface CommandActionDeps {
    draft: {
        get(): string;
        set(text: string): void;
    };
    /** The turn door's submit: sends what the box holds. */
    submit: () => void;
    /** Put text in the box and focus it (an Actions entry that needs arguments). */
    seed: (text: string) => void;
    /** Record and run a command line (`runCommandLine`, wired to the chat). */
    runCommand: (line: string) => Promise<CommandRunResult>;
    /** Ask the host about a `//` line (not recorded: it is a message). Rejects when the host refused. */
    ask: (line: string) => Promise<ComposerInputResult>;
    /** Show a reply or failure that has no transcript row to live in (the chat could not record it, or no host answered). */
    showFailure: (reply: ComposerReply) => void;
}
declare function composerCommandActions(deps: CommandActionDeps): {
    submitLine: () => void;
    run: (line: string) => void;
    choose: (help: ComposerHelpModel, id: string) => void;
    queueOr: (queueAfter: () => void) => () => void;
};

export { type CommandActionDeps, type CommandRow, type CommandRunPorts, type CommandRunResult, type CommandRunStatus, CommandRuns, type CommandRunsState, type ComposerCommand, type ComposerCommandArg, type ComposerCommandAvailability, type ComposerCommandChoice, type ComposerCommandExecutor, type ComposerCommandFlag, ComposerCommandGoneError, type ComposerCommandHostPort, type ComposerCommandInput, type ComposerCommandLabels, type ComposerCommandProblem, type ComposerCommandRegistry, type ComposerCommandsInit, type ComposerDispatchDeps, type ComposerDispatchText, type ComposerExecutionContext, type ComposerHelpEntry, type ComposerHelpModel, type ComposerInput, type ComposerInputResult, type ComposerJobPorts, type ComposerJobReply, type ComposerJobRequest, type ComposerJobStarter, type ComposerLine, type ComposerOutcome, type ComposerReply, type ComposerReplyAction, type ComposerStarted, HELP_COMMAND_ID, type LocalComposerHostOptions, type RefusedRuns, type ReplyRow, actionExecutor, classifyComposerLine, commandRunStatus, composerCommandActions, composerCommandName, createComposerCommandRegistry, createLocalComposerHost, describeComposerProblem, handleComposerInput, isCommandLine, isComposerReply, mayBeComposerCommand, parseComposerInput, persistableReply, replyFromContent, replyRowOf, replyText, replyToComposerLine, runCommandLine, startComposerJob, storedComposerReply };
