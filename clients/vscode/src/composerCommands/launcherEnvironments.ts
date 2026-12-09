/**
 * The launcher runs the canvas Environments panel lists (UX-01: "browser runs AND VSIX launcher runs").
 *
 * A launcher run holds an application runtime; it registers the runtime's `LauncherEnvironmentControl` (the
 * launcher server entry of `@seanhogg/builderforce-webcontainers` owns that contract) here, one per run, under its
 * id — the runtime's projection (`projectEnvironment`), its recent output, a change event and the four things the
 * panel may do (restart / stop / start a service, stop the environment). This registry:
 *  - lists every registered run as `{ id, view, logs }` (`entries`), the payload of the `environments.frame` the
 *    webview's launcher source replaces its list with (`panels/bridgeProtocol.ts`). Output the runtime did not date
 *    is dated once here (`launcherLogStamp.ts`);
 *  - tells `onDidChange` listeners when a run appeared, left or changed — coalesced, so a burst of runtime events
 *    (every service of an environment starting) is ONE frame, not one per event;
 *  - runs an `environments.command` against the named run's runtime (`command`), rejecting for a run that is gone,
 *    a service command with no service or a service the environment does not have, and — for the commands that
 *    re-run the launcher's own commands (restart, start) — an untrusted workspace; so the webview request fails
 *    visibly instead of hanging or reaching the runtime.
 * No vscode import: the transport (`workspace/workspaceEnvironmentHandlers.ts`, `notifyLauncherEnvironments`) lives
 * beside the other bridge frames, and the host's trust and wording arrive through `configure`.
 */
import type { LauncherEnvironmentControl } from "@seanhogg/builderforce-webcontainers/launcher/server";
import type { LauncherEnvironmentCommand, LauncherEnvironmentEntry, LauncherEnvironmentLogLine } from "../panels/bridgeProtocol";
import { stampLogLines } from "./launcherLogStamp";

/** The coalescing window: runtime events inside it become one frame. */
export const ENVIRONMENT_FRAME_DELAY_MS = 50;

/** The words of a refused command (the host supplies them localized; these are the plain defaults). */
export interface LauncherEnvironmentText {
  gone(id: string): string;
  noService(id: string, serviceId: string): string;
  needsService(command: string): string;
  untrusted: string;
  /** A request that names no known command. */
  notACommand: string;
}

const PLAIN_TEXT: LauncherEnvironmentText = {
  gone: (id) => `The launcher environment "${id}" is no longer running.`,
  noService: (id, serviceId) => `The launcher environment "${id}" has no service "${serviceId}".`,
  needsService: (command) => `"${command}" needs a service.`,
  untrusted: "Trust this workspace before restarting or starting a launcher service.",
  notACommand: "Not an environment command.",
};

/** What the host decides: whether the workspace is trusted, and how a refusal is worded. */
export interface LauncherEnvironmentsConfig {
  trusted?: () => boolean;
  text?: LauncherEnvironmentText;
}

/** The commands that make the launcher run its own commands again — what an untrusted workspace may not do. */
const RERUNS_COMMANDS: readonly LauncherEnvironmentCommand[] = ["restart", "startService"];

interface Run {
  control: LauncherEnvironmentControl;
  off: () => void;
  /** The last window sent, dated (`stampLogLines`). */
  logs: LauncherEnvironmentLogLine[];
}

export class LauncherEnvironments {
  private readonly runs = new Map<string, Run>();
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private trusted: () => boolean = () => true;
  private text: LauncherEnvironmentText = PLAIN_TEXT;

  constructor(private readonly delayMs: number = ENVIRONMENT_FRAME_DELAY_MS) {}

  /** Set how the host judges workspace trust and words a refusal. */
  configure(config: LauncherEnvironmentsConfig): void {
    if (config.trusted) this.trusted = config.trusted;
    if (config.text) this.text = config.text;
  }

  /** List a run under `id` (a second registration of the id replaces the first). Returns the removal. */
  register(id: string, control: LauncherEnvironmentControl): () => void {
    this.runs.get(id)?.off();
    const entry: Run = { control, off: control.onChange(() => this.changed()), logs: [] };
    this.runs.set(id, entry);
    this.changed();
    return () => {
      if (this.runs.get(id) !== entry) return;
      entry.off();
      this.runs.delete(id);
      this.changed();
    };
  }

  /** Every registered run that still has an environment. */
  entries(): LauncherEnvironmentEntry[] {
    const out: LauncherEnvironmentEntry[] = [];
    for (const [id, run] of this.runs) {
      const view = run.control.view();
      if (!view) continue;
      const lines = run.control.logs?.();
      if (lines) run.logs = stampLogLines(run.logs, lines, Date.now());
      out.push({ id, view, ...(lines ? { logs: run.logs } : {}) });
    }
    return out;
  }

  /** Hear a change, coalesced. Returns the unsubscribe. */
  onDidChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** The refusal for a request that is not one of the panel's commands, worded for the host's language. */
  notACommand(): string {
    return this.text.notACommand;
  }

  /** Run a panel command against the run `id`. */
  async command(id: string, command: LauncherEnvironmentCommand, serviceId?: string): Promise<void> {
    const control = this.runs.get(id)?.control;
    if (!control) throw new Error(this.text.gone(id));
    if (command === "stopEnvironment") return control.stopAll();
    if (!serviceId) throw new Error(this.text.needsService(command));
    // Only a service this environment has: the id comes from the webview, and the runtime acts on whatever it is given.
    if (!control.view()?.services.some((service) => service.id === serviceId)) throw new Error(this.text.noService(id, serviceId));
    if (RERUNS_COMMANDS.includes(command) && !this.trusted()) throw new Error(this.text.untrusted);
    if (command === "restart") return control.restart(serviceId);
    if (command === "stopService") return control.stopService(serviceId);
    return control.startService(serviceId);
  }

  private changed(): void {
    if (this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      for (const listener of [...this.listeners]) listener();
    }, this.delayMs);
  }

  /** Release every run and pending frame (extension deactivate). */
  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    for (const { off } of this.runs.values()) off();
    this.runs.clear();
    this.listeners.clear();
  }
}

/** The extension host's one registry of launcher environments. */
export const launcherEnvironments = new LauncherEnvironments();

/** What the host hands `registerLauncherEnvironments`: the frame to push, the trust test and the words. */
export interface LauncherEnvironmentsHost extends LauncherEnvironmentsConfig {
  /** Re-push the launcher environments to every surface (coalesced by the registry). */
  notify: () => void;
}

/**
 * Wire the registry into the extension at activation: set the host's trust and wording, push a frame whenever a run
 * appears, leaves or changes, and release every run on deactivate.
 */
export function registerLauncherEnvironments(
  context: { subscriptions: Array<{ dispose(): unknown }> },
  host: LauncherEnvironmentsHost,
  registry: LauncherEnvironments = launcherEnvironments,
): void {
  registry.configure(host);
  context.subscriptions.push({ dispose: registry.onDidChange(host.notify) }, { dispose: () => registry.dispose() });
}
