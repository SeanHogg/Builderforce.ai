"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/composerCommands/index.ts
var composerCommands_exports = {};
__export(composerCommands_exports, {
  CommandRuns: () => CommandRuns,
  ComposerCommandGoneError: () => ComposerCommandGoneError,
  HELP_COMMAND_ID: () => HELP_COMMAND_ID,
  actionExecutor: () => actionExecutor,
  classifyComposerLine: () => classifyComposerLine,
  commandRunStatus: () => commandRunStatus,
  composerCommandActions: () => composerCommandActions,
  composerCommandName: () => composerCommandName,
  createComposerCommandRegistry: () => createComposerCommandRegistry,
  createLocalComposerHost: () => createLocalComposerHost,
  describeComposerProblem: () => describeComposerProblem,
  handleComposerInput: () => handleComposerInput,
  isCommandLine: () => isCommandLine,
  isComposerReply: () => isComposerReply,
  mayBeComposerCommand: () => mayBeComposerCommand,
  parseComposerInput: () => parseComposerInput,
  persistableReply: () => persistableReply,
  replyFromContent: () => replyFromContent,
  replyRowOf: () => replyRowOf,
  replyText: () => replyText,
  replyToComposerLine: () => replyToComposerLine,
  runCommandLine: () => runCommandLine,
  startComposerJob: () => startComposerJob,
  storedComposerReply: () => storedComposerReply
});
module.exports = __toCommonJS(composerCommands_exports);

// src/composerCommands/parse.ts
var COMMAND = /^\/([a-z][a-z-]*)(?:\s|$)/;
function composerCommandName(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("//")) return void 0;
  return COMMAND.exec(trimmed)?.[1];
}
function tokenize(rest) {
  const tokens = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let match = pattern.exec(rest); match; match = pattern.exec(rest)) {
    tokens.push(match[1] ?? match[2] ?? match[3] ?? "");
  }
  return tokens;
}
function splitList(value) {
  return value.split(",").map((part) => part.trim()).filter(Boolean);
}
function matchChoice(value, choices) {
  const wanted = value.toLowerCase();
  return choices.find((choice) => choice.value.toLowerCase() === wanted)?.value;
}
function checkChoices(name, values, choices, problems, open = false) {
  if (!choices) return values;
  return values.map((value) => {
    const canonical = matchChoice(value, choices);
    if (canonical === void 0) {
      if (open) return value;
      problems.push({ code: "bad-choice", name, value, choices: choices.map((choice) => choice.value) });
      return value;
    }
    return canonical;
  });
}
function parseArguments(command, tokens) {
  const problems = [];
  const args = {};
  const positionals = [];
  const flagValues = /* @__PURE__ */ new Map();
  const flags = command.flags ?? [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token.startsWith("--") || token.length === 2) {
      positionals.push(token);
      continue;
    }
    const eq = token.indexOf("=");
    const name = (eq === -1 ? token.slice(2) : token.slice(2, eq)).toLowerCase();
    const flag = flags.find((candidate) => candidate.name === name);
    if (!flag) {
      problems.push({ code: "unknown-flag", name });
      continue;
    }
    let value;
    if (eq !== -1) value = token.slice(eq + 1);
    else if (index + 1 < tokens.length && !tokens[index + 1].startsWith("--")) value = tokens[++index];
    const values = value === void 0 ? [] : flag.multiple ? splitList(value) : [value];
    if (values.length === 0 || values.every((entry) => entry === "")) {
      problems.push({ code: "missing-value", name });
      continue;
    }
    const seen = flagValues.get(name);
    if (seen && !flag.multiple) {
      problems.push({ code: "duplicate-flag", name });
      continue;
    }
    flagValues.set(name, [...seen ?? [], ...checkChoices(name, values, flag.choices, problems)]);
  }
  let cursor = 0;
  for (const arg of command.args) {
    if (arg.multiple) {
      const values = positionals.slice(cursor).flatMap(splitList);
      cursor = positionals.length;
      if (values.length > 0) args[arg.name] = checkChoices(arg.name, values, arg.choices, problems, arg.open);
      else if (arg.required) problems.push({ code: "missing-arg", name: arg.name });
      continue;
    }
    const value = positionals[cursor];
    if (value === void 0) {
      if (arg.required) problems.push({ code: "missing-arg", name: arg.name });
      continue;
    }
    cursor += 1;
    args[arg.name] = checkChoices(arg.name, [value], arg.choices, problems, arg.open)[0];
  }
  for (const extra of positionals.slice(cursor)) problems.push({ code: "extra-arg", value: extra });
  for (const flag of flags) {
    const values = flagValues.get(flag.name);
    if (values) args[flag.name] = flag.multiple ? values : values[0];
    else if (flag.required) problems.push({ code: "missing-flag", name: flag.name });
  }
  return { args, problems };
}
function parseComposerInput(text, registry) {
  const trimmed = text.trim();
  if (trimmed.startsWith("//")) return { kind: "escaped", text: text.trimStart().slice(1) };
  const match = COMMAND.exec(trimmed);
  if (!match) return { kind: "message" };
  const name = match[1];
  const command = registry.get(name);
  if (!command) return { kind: "unknown", name };
  if (command.availability && !command.availability.ok) return { kind: "unavailable", id: command.id, reason: command.availability.reason };
  const { args, problems } = parseArguments(command, tokenize(trimmed.slice(match[0].length)));
  if (problems.length > 0) return { kind: "invalid", id: command.id, problems };
  return { kind: "command", id: command.id, args, raw: trimmed };
}
function describeComposerProblem(problem) {
  switch (problem.code) {
    case "missing-arg":
      return `Missing <${problem.name}>`;
    case "missing-flag":
      return `Missing --${problem.name}`;
    case "missing-value":
      return `--${problem.name} needs a value`;
    case "bad-choice":
      return `"${problem.value}" is not a valid ${problem.name} (one of: ${problem.choices.join(", ")})`;
    case "unknown-flag":
      return `Unknown option --${problem.name}`;
    case "duplicate-flag":
      return `--${problem.name} was given twice`;
    case "extra-arg":
      return `Unexpected "${problem.value}"`;
  }
}

// src/composerCommands/registry.ts
var HELP_COMMAND_ID = "help";
var COMMAND_ID = /^[a-z][a-z-]*$/;
function helpCommand(ids) {
  return {
    id: HELP_COMMAND_ID,
    syntax: "/help [command]",
    args: [{ name: "command", required: false, choices: ids.map((value) => ({ value })) }],
    example: ids[0] ? `/help ${ids[0]}` : "/help"
  };
}
function toHelpEntry(command, labels) {
  const flags = command.flags ?? [];
  return {
    id: command.id,
    syntax: command.syntax,
    description: labels.describe(command.id),
    args: command.args,
    flags,
    example: command.example,
    availability: command.availability ?? { ok: true },
    runnable: !command.args.some((arg) => arg.required) && !flags.some((flag) => flag.required),
    insertText: `/${command.id} `
  };
}
function createComposerCommandRegistry(entries, labels) {
  const seen = /* @__PURE__ */ new Set();
  for (const entry of entries) {
    if (!COMMAND_ID.test(entry.id)) throw new Error(`Composer command id "${entry.id}" must match ${COMMAND_ID}`);
    if (entry.id === HELP_COMMAND_ID) throw new Error('Composer command "help" is built in');
    if (seen.has(entry.id)) throw new Error(`Composer command "${entry.id}" is registered twice`);
    seen.add(entry.id);
  }
  const commands = [helpCommand(entries.map((entry) => entry.id)), ...entries];
  const byId = new Map(commands.map((command) => [command.id, command]));
  const all = () => commands.map((command) => toHelpEntry(command, labels));
  const helpForUnknown = (name) => ({ entries: all(), unknown: name });
  return {
    list: () => commands,
    get: (id) => byId.get(id),
    help: (id) => {
      if (id === void 0) return { entries: all() };
      const command = byId.get(id.toLowerCase());
      return command ? { entries: [toHelpEntry(command, labels)] } : helpForUnknown(id);
    },
    helpForUnknown
  };
}

// src/composerCommands/reply.ts
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
function isHelpChoice(value) {
  return isRecord(value) && typeof value.value === "string" && (value.label === void 0 || typeof value.label === "string");
}
function isHelpParam(value) {
  return isRecord(value) && typeof value.name === "string" && (value.openHint === void 0 || typeof value.openHint === "string") && (value.open === void 0 || typeof value.open === "boolean") && (value.choices === void 0 || Array.isArray(value.choices) && value.choices.every(isHelpChoice));
}
function isHelpEntry(value) {
  if (!isRecord(value)) return false;
  const availability = value.availability;
  const availabilityOk = isRecord(availability) && (availability.ok === true || availability.ok === false && typeof availability.reason === "string");
  return typeof value.id === "string" && typeof value.syntax === "string" && typeof value.description === "string" && typeof value.example === "string" && typeof value.insertText === "string" && typeof value.runnable === "boolean" && Array.isArray(value.args) && value.args.every(isHelpParam) && Array.isArray(value.flags) && value.flags.every(isHelpParam) && availabilityOk;
}
function isComposerReply(value) {
  if (!isRecord(value)) return false;
  if (value.kind === "help") {
    const help = value.help;
    return isRecord(help) && Array.isArray(help.entries) && help.entries.every(isHelpEntry) && (help.unknown === void 0 || typeof help.unknown === "string") && (value.lines === void 0 || isStringArray(value.lines));
  }
  if (value.kind !== "text") return false;
  if (value.tone !== "info" && value.tone !== "error" || !isStringArray(value.lines)) return false;
  if (value.link !== void 0 && typeof value.link !== "string") return false;
  if (value.refusal !== void 0 && value.refusal !== "unavailable") return false;
  if (value.actions === void 0) return true;
  return Array.isArray(value.actions) && value.actions.every((action) => isRecord(action) && typeof action.label === "string" && typeof action.command === "string");
}
function storedComposerReply(stored, liveHelp) {
  if (isRecord(stored) && stored.kind === "help" && stored.help === void 0 && liveHelp) {
    const lines = isStringArray(stored.lines) ? stored.lines : void 0;
    return { kind: "help", help: liveHelp, ...lines ? { lines } : {} };
  }
  return isComposerReply(stored) ? stored : null;
}
function replyFromContent(content) {
  return { kind: "text", tone: "info", lines: content.split("\n").filter((line) => line.trim().length > 0) };
}

// src/composerCommands/dispatch.ts
var messageOf = (error) => error instanceof Error ? error.message : String(error);
function actionExecutor(actions) {
  return async (args, context) => {
    const action = String(args.action);
    const run = actions[action];
    if (!run) throw new Error(`no executor for the "${action}" action`);
    return context ? run(args, context) : run(args);
  };
}
var ComposerCommandGoneError = class extends Error {
  constructor(id) {
    super(`the "${id}" command is no longer available here`);
    this.id = id;
    this.name = "ComposerCommandGoneError";
  }
  id;
};
var errorReply = (lines) => ({ kind: "text", tone: "error", lines });
function classifyComposerLine(text, registry) {
  const input = parseComposerInput(text, registry);
  switch (input.kind) {
    case "message":
      return { handled: false };
    case "escaped":
      return { handled: false, text: input.text };
    default:
      return { handled: true, input };
  }
}
async function replyToComposerLine(input, deps) {
  const { registry, text: copy, executors } = deps;
  switch (input.kind) {
    case "unknown":
      return { kind: "help", help: registry.helpForUnknown(input.name) };
    case "unavailable":
      return { kind: "text", tone: "error", refusal: "unavailable", lines: [copy.unavailable(input.id, input.reason)] };
    case "invalid":
      return { kind: "help", help: registry.help(input.id), lines: [copy.invalid(input.id), ...input.problems.map((problem) => copy.problem(problem))] };
    case "command": {
      if (input.id === HELP_COMMAND_ID) {
        const about = input.args.command;
        return { kind: "help", help: registry.help(typeof about === "string" ? about : void 0) };
      }
      const run = executors[input.id];
      if (!run) return { kind: "help", help: registry.helpForUnknown(input.id) };
      try {
        const signal = deps.signal?.();
        return await (signal ? run(input.args, { signal }) : run(input.args));
      } catch (error) {
        if (error instanceof ComposerCommandGoneError) return { kind: "help", help: registry.helpForUnknown(input.id) };
        const mapped = deps.mapError?.(error, input.id);
        if (mapped) return mapped;
        return errorReply([copy.failed(input.id, messageOf(error))]);
      }
    }
  }
}
async function handleComposerInput(text, deps) {
  const line = classifyComposerLine(text, deps.registry);
  return line.handled ? { handled: true, reply: await replyToComposerLine(line.input, deps) } : line;
}

// src/composerCommandRows.ts
var COMPOSER_COMMAND_META_KEY = "composerCommand";
function composerCommandMetadata(row) {
  return JSON.stringify({
    [COMPOSER_COMMAND_META_KEY]: row.kind,
    ...row.jobId ? { jobId: row.jobId } : {},
    ...row.reply !== void 0 ? { reply: row.reply } : {}
  });
}

// src/composerCommands/replyRow.ts
function persistableReply(reply) {
  if (reply.kind !== "text" || !reply.link) return reply;
  const hash = reply.link.indexOf("#");
  return hash < 0 ? reply : { ...reply, link: reply.link.slice(0, hash) };
}
function replyText(reply) {
  if (reply.kind === "text") return [...reply.lines, ...reply.link ? [reply.link] : []].join("\n");
  return [...reply.lines ?? [], ...reply.help.entries.map((entry) => `${entry.syntax} \u2014 ${entry.description}`)].join("\n");
}
function replyRowOf(jobId, reply) {
  const stored = persistableReply(reply);
  return {
    role: "assistant",
    content: replyText(stored),
    metadata: composerCommandMetadata({ kind: "reply", jobId, reply: stored }),
    eventKey: `composer:${jobId}:reply`
  };
}

// src/composerCommands/jobs.ts
var messageOf2 = (error) => error instanceof Error ? error.message : String(error);
var errorReply2 = (message) => ({ kind: "text", tone: "error", lines: [message] });
var SAFE_JOB_ID = /^[\w-]{1,64}$/;
async function startComposerJob(request, ports) {
  const { line } = request;
  const name = line.trim().split(/\s+/)[0] ?? "";
  let started;
  try {
    started = await ports.host.begin(line);
  } catch (error) {
    started = { handled: true, reply: Promise.reject(error) };
  }
  if (!started.handled) return started.text === void 0 ? { handled: false } : { handled: false, text: started.text };
  const jobId = request.jobId !== void 0 && SAFE_JOB_ID.test(request.jobId) ? request.jobId : (ports.newJobId ?? (() => crypto.randomUUID()))();
  void (async () => {
    const reply = await started.reply.catch((error) => {
      ports.report?.(`[composer] ${name}: ${messageOf2(error)}`);
      return errorReply2(messageOf2(error));
    });
    let recorded = false;
    if (request.chatId !== void 0 && ports.record) {
      try {
        await ports.record(request.chatId, replyRowOf(jobId, reply));
        recorded = true;
      } catch (error) {
        ports.report?.(`[composer] ${name}: the reply could not be recorded in chat ${request.chatId}: ${messageOf2(error)}`);
      }
    }
    try {
      ports.post({ jobId, reply, recorded });
    } catch (error) {
      ports.report?.(`[composer] ${name}: the reply could not be pushed to its panel: ${messageOf2(error)}`);
    }
  })();
  return { handled: true, jobId };
}

// src/composerCommands/localHost.ts
function createLocalComposerHost(opts) {
  const listeners = /* @__PURE__ */ new Set();
  const begin = async (line) => {
    const registry = opts.registry();
    const parsed = classifyComposerLine(line, registry);
    if (!parsed.handled) return parsed;
    const reply = replyToComposerLine(parsed.input, {
      registry,
      text: opts.text,
      executors: opts.executors(),
      ...opts.mapError ? { mapError: opts.mapError } : {},
      ...opts.signal ? { signal: opts.signal } : {}
    });
    return { handled: true, reply };
  };
  const post = (frame) => {
    for (const listener of [...listeners]) {
      try {
        listener(frame);
      } catch (error) {
        opts.report?.(`[composer] a reply listener failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };
  return {
    input: (req) => startComposerJob(
      {
        line: req.text,
        ...req.chatId === void 0 ? {} : { chatId: req.chatId },
        ...req.jobId === void 0 ? {} : { jobId: req.jobId }
      },
      {
        host: { begin },
        post,
        record: opts.record,
        ...opts.newJobId ? { newJobId: opts.newJobId } : {},
        ...opts.report ? { report: opts.report } : {}
      }
    ),
    onReply: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

// src/composerCommands/runStore.ts
var CommandRuns = class {
  state = { pending: /* @__PURE__ */ new Set(), answered: /* @__PURE__ */ new Set(), live: /* @__PURE__ */ new Map() };
  listeners = /* @__PURE__ */ new Set();
  /** A run was started: its line is being recorded and the host asked. */
  start(runId) {
    this.set({ ...this.state, pending: new Set(this.state.pending).add(runId) });
  }
  /** The run will get no reply from this panel's host (refused, or not a command after all). */
  abandon(runId) {
    if (!this.state.pending.has(runId)) return;
    const pending = new Set(this.state.pending);
    pending.delete(runId);
    this.set({ ...this.state, pending });
  }
  /** The host pushed the run's reply. */
  settle(runId, reply) {
    const pending = new Set(this.state.pending);
    pending.delete(runId);
    this.set({
      pending,
      answered: new Set(this.state.answered).add(runId),
      live: new Map(this.state.live).set(runId, reply)
    });
  }
  /** `useSyncExternalStore`'s subscribe. */
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  /** `useSyncExternalStore`'s snapshot: a new object whenever a run changes. */
  snapshot = () => this.state;
  set(next) {
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }
};
function commandRunStatus(runId, state, persistedAnswered) {
  if (persistedAnswered.has(runId) || state.answered.has(runId)) return "done";
  return state.pending.has(runId) ? "running" : "interrupted";
}

// src/composerCommands/runLine.ts
var messageOf3 = (error) => error instanceof Error ? error.message : String(error);
async function runCommandLine(line, ports, refused = /* @__PURE__ */ new Map()) {
  const again = refused.get(line);
  const runId = again?.runId ?? ports.newRunId();
  ports.runs.start(runId);
  let chatId;
  if (again) {
    chatId = again.chatId;
  } else {
    try {
      chatId = await ports.record([{
        role: "user",
        content: line,
        metadata: composerCommandMetadata({ kind: "input", jobId: runId }),
        eventKey: `composer:${runId}:input`
      }]);
    } catch (error) {
      ports.runs.abandon(runId);
      return { kind: "unrecorded", error: messageOf3(error) };
    }
  }
  try {
    const ack = await ports.ask({ text: line, chatId, jobId: runId });
    refused.delete(line);
    if (ack.handled) return { kind: "started" };
    ports.runs.abandon(runId);
    return { kind: "notCommand", ...ack.text === void 0 ? {} : { text: ack.text } };
  } catch (error) {
    ports.runs.abandon(runId);
    refused.set(line, { runId, chatId });
    return { kind: "refused", error: messageOf3(error) };
  }
}

// src/composerCommands/actions.ts
var ESCAPED_LINE = /^\s*\/\//;
function isCommandLine(text) {
  return composerCommandName(text) !== void 0;
}
function mayBeComposerCommand(text) {
  return isCommandLine(text) || ESCAPED_LINE.test(text);
}
var errorReply3 = (message) => ({ kind: "text", tone: "error", lines: [message] });
var messageOf4 = (error) => error instanceof Error ? error.message : String(error);
function composerCommandActions(deps) {
  const { draft, submit, seed, runCommand, ask, showFailure } = deps;
  const settle = (result, typed) => {
    switch (result.kind) {
      case "started":
        return;
      // the host owns it from here: its reply row and frame follow
      case "unrecorded":
      case "refused":
        if (typed !== void 0) draft.set(typed);
        showFailure(errorReply3(result.error));
        return;
      case "notCommand":
        if (typed !== void 0) draft.set(result.text ?? typed);
        return;
    }
  };
  const run = (line) => {
    void runCommand(line).then((result) => settle(result));
  };
  const submitLine = () => {
    const text = draft.get().trim();
    if (!mayBeComposerCommand(text)) {
      submit();
      return;
    }
    draft.set("");
    if (isCommandLine(text)) {
      void runCommand(text).then((result) => settle(result, text));
      return;
    }
    void ask(text).then(
      (result) => {
        draft.set(result.handled ? text : result.text ?? text);
        if (!result.handled) submit();
      },
      (error) => {
        draft.set(text);
        showFailure(errorReply3(messageOf4(error)));
      }
    );
  };
  const choose = (help, id) => {
    const entry = help.entries.find((candidate) => candidate.id === id);
    if (!entry) return;
    if (entry.runnable) run(`/${entry.id}`);
    else seed(entry.insertText);
  };
  const queueOr = (queueAfter) => () => {
    if (mayBeComposerCommand(draft.get().trim())) submitLine();
    else queueAfter();
  };
  return { submitLine, run, choose, queueOr };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CommandRuns,
  ComposerCommandGoneError,
  HELP_COMMAND_ID,
  actionExecutor,
  classifyComposerLine,
  commandRunStatus,
  composerCommandActions,
  composerCommandName,
  createComposerCommandRegistry,
  createLocalComposerHost,
  describeComposerProblem,
  handleComposerInput,
  isCommandLine,
  isComposerReply,
  mayBeComposerCommand,
  parseComposerInput,
  persistableReply,
  replyFromContent,
  replyRowOf,
  replyText,
  replyToComposerLine,
  runCommandLine,
  startComposerJob,
  storedComposerReply
});
//# sourceMappingURL=composerCommands.cjs.map