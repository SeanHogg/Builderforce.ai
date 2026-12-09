/**
 * The local launchers this extension host has started: ONE per workspace folder, launched folder or
 * launched page. A second `/launch` of the same one reuses it — also while it is still starting, so two
 * quick `/launch`es never start two servers — unless it asks for another environment, which replaces it.
 * `/launch stop` closes it, and disposing the registry — on extension deactivate, through
 * `context.subscriptions` — closes every one, so no loopback server outlives the editor.
 *
 * The key rule lives HERE and nowhere else: the real path (`realPath`, the workspace port's own), made
 * canonical (`canonicalKey`). Each entry also remembers the paths it was started and reached by, so it
 * is found again by the path that was typed even after the file it names was deleted or a folder gained
 * an `index.html` (`held`).
 */
import type { LauncherEnvironmentControl } from "@seanhogg/builderforce-webcontainers/launcher/server";
import type { LauncherCa } from "./launcherTrust";
import { canonicalKey, realPathOrSelf } from "./realPath";

export interface RunningLauncher {
  /** `https://localhost:<port>/#token=…` — the fragment carries the per-launch token. */
  readonly url: string;
  readonly port?: number;
  /** The local CA the launcher's HTTPS certificate chains to (`LocalLauncher.ca`); null/absent without TLS. */
  readonly ca?: LauncherCa | null;
  /** The running application's environment (`LocalLauncher.environment`): what the canvas Environments panel lists and drives. Absent: it is not listed. */
  readonly environment?: LauncherEnvironmentControl;
  close(): Promise<void>;
}

/** A held launcher, as callers see it. */
export interface HeldLauncher {
  /** The canonical real-path key it is held under — stopping a held launcher goes by it, not by resolving `path` again (a file deleted or a link changed since). */
  readonly key: string;
  /** The path it was started for (a folder, or a page's file). */
  readonly path: string;
  environment: string | undefined;
  launcher: Promise<RunningLauncher>;
}

interface Entry extends HeldLauncher {
  /** Canonical keys of every path it answers to: where it was started, and each path it was reached by. */
  names: Set<string>;
}

export class FolderLaunchers {
  private readonly byKey = new Map<string, Entry>();
  private readonly closing = new Map<string, Promise<boolean>>();
  private readonly ports = new Map<string, number>();
  private disposed = false;

  /** `realPath` is the workspace port's, so launchers and the scope checks resolve links the same way. */
  constructor(
    private readonly realPath: (file: string) => Promise<string> = realPathOrSelf,
    private readonly origins?: { read(key: string): number | undefined; save(key: string, port: number): PromiseLike<void> },
  ) {}

  private async keyOf(path: string): Promise<string> {
    return canonicalKey(await this.realPath(path));
  }

  /** The launcher running (or starting) for a folder or page, if any. */
  async running(path: string): Promise<HeldLauncher | undefined> {
    return this.byKey.get(await this.keyOf(path));
  }

  /**
   * The launcher any of these paths names, by real path or by a path it was started or reached by —
   * without touching the file system for the second kind, so it still answers after a file is gone.
   */
  async held(paths: readonly string[]): Promise<HeldLauncher | undefined> {
    for (const path of paths) {
      const key = await this.keyOf(path);
      const byKey = this.byKey.get(key);
      if (byKey) return byKey;
      for (const entry of this.byKey.values()) if (entry.names.has(canonicalKey(path)) || entry.names.has(key)) return entry;
    }
    return undefined;
  }

  /**
   * Start one for the folder and hold it, remembering the `reachedBy` paths too. Registered BEFORE it
   * resolves — and with nothing awaited between the lookup and the registration — so two quick calls
   * share one start (the second gets the same launcher); a start that fails is forgotten again.
   * Another environment closes the held launcher first, and this one starts only after that close.
   */
  async start(
    folder: string,
    environment: string | undefined,
    start: (port?: number) => Promise<RunningLauncher>,
    reachedBy: readonly string[] = [],
  ): Promise<RunningLauncher> {
    const key = await this.keyOf(folder);
    if (this.disposed) throw new Error("The launcher registry was closed");
    const prior = this.byKey.get(key);
    if (prior && prior.environment === environment) return prior.launcher;
    // Registered at once (nothing awaited since the lookup), so the NEWEST request always replaces the newest entry. A held launcher
    // for another environment is closed first, and this start waits for that close — no two servers overlap, and a close that fails
    // rejects this launcher (which the caller reports).
    const closing = prior ? this.stopEntry(prior) : this.closing.get(key);
    const launcher = Promise.resolve(closing).then(async () => {
      if (this.disposed) throw new Error("The launcher registry was closed");
      // Browser storage is partitioned by port. Replacing a launcher must reopen
      // the existing project origin so acknowledged native database writes survive.
      const previousPort = this.ports.get(key) ?? this.origins?.read(key);
      const opened = await start(previousPort);
      if (opened.port !== undefined && opened.port !== previousPort) {
        try { await this.origins?.save(key, opened.port); }
        catch (error) { await opened.close(); throw error; }
        this.ports.set(key, opened.port);
      }
      return opened;
    });
    const names = new Set([key, ...reachedBy.map(canonicalKey)]);
    const entry: Entry = { key, path: folder, environment, launcher, names };
    this.byKey.set(key, entry);
    launcher.catch(() => {
      if (this.byKey.get(key) === entry) this.byKey.delete(key);
    });
    return launcher;
  }

  /** Close the folder's launcher (by path, or the held one given). False when none was running. */
  async stop(target: string | HeldLauncher): Promise<boolean> {
    const entry = this.byKey.get(typeof target === "string" ? await this.keyOf(target) : target.key);
    if (!entry || (typeof target !== "string" && target !== entry)) return false;
    return this.stopEntry(entry);
  }

  private stopEntry(entry: Entry): Promise<boolean> {
    if (this.byKey.get(entry.key) === entry) this.byKey.delete(entry.key);
    const closing = entry.launcher.then(async launcher => {
      await launcher.close();
      return true;
    }, () => false).finally(() => {
      if (this.closing.get(entry.key) === closing) this.closing.delete(entry.key);
    });
    this.closing.set(entry.key, closing);
    return closing;
  }

  /** Deactivation also waits for closes already requested by Stop or replacement. */
  async closeAll(onError: (error: unknown) => void): Promise<void> {
    this.disposed = true;
    const pending = new Set(this.closing.values());
    for (const entry of [...this.byKey.values()]) pending.add(this.stopEntry(entry));
    for (const result of await Promise.allSettled(pending)) if (result.status === "rejected") onError(result.reason);
  }
}
