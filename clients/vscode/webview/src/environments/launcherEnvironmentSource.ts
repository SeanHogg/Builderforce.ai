/**
 * The VS Code launcher runs as an `EnvironmentSource` of the canvas Environments panel (UX-01).
 *
 * The extension host sends every running launcher's environment whole (`environments.frame`:
 * `{ id, view, logs }[]`, `src/panels/bridgeProtocol.ts`); this source turns each into the SAME `RunSession` surface
 * the panel already reads for a browser run — `environment()`, `services()`, `restart`, `stopService`, `startService`,
 * `stop`, `logs`, `onState` — with the four controls sent back to the host as commands. So the panel and its detail
 * view carry no launcher-specific branch. One session per id is kept across frames (a frame updates it in place and
 * tells its `onState` listeners), and an id missing from a frame is a run that ended: its session is stopped and its
 * log streams closed.
 *
 * Transport-free: `bridgeLauncherSource.ts` binds it to the webview bridge.
 */
import type { EnvironmentSource, LiveEnvironment } from '@/lib/runTarget/environmentRegistry';
import type { RunLogLine, RunService, RunSession } from '@/lib/runTarget/runTarget';
import { SERVICE_STATE } from '@/lib/runTarget/serviceStateMap';
import type { LauncherEnvironmentCommand, LauncherEnvironmentEntry } from '../../../src/panels/bridgeProtocol';

export interface LauncherEnvironmentTransport {
  /** Ask the host for the current frame (a panel that opened after the last change). */
  sync(): void;
  /** Run one command in the launcher's runtime; rejects with the host's reason. */
  command(envId: string, command: LauncherEnvironmentCommand, serviceId?: string): Promise<void>;
}

/**
 * Where a log stream has read up to: the last window of lines it saw. Every frame carries the host's recent TAIL, so
 * the next window overlaps this one; the overlap is found by POSITION (the longest run the old window ends with and
 * the new one starts with), never by what a line says — a program that prints the same line twice in a millisecond
 * printed it twice.
 */
export interface LogCursor {
  tail: readonly RunLogLine[];
}

const sameLine = (a: RunLogLine, b: RunLogLine) => a.serviceId === b.serviceId && a.at === b.at && a.text === b.text && a.source === b.source;

/** How many lines `previous` ends with that `next` starts with (the longest such run). */
function overlapOf(previous: readonly RunLogLine[], next: readonly RunLogLine[]): number {
  for (let k = Math.min(previous.length, next.length); k > 0; k--) {
    let same = true;
    for (let i = 0; i < k && same; i++) same = sameLine(previous[previous.length - k + i]!, next[i]!);
    if (same) return k;
  }
  return 0;
}

/** The lines of `lines` this cursor has not sent, in order; advances the cursor. */
export function takeNewLines(lines: readonly RunLogLine[], cursor: LogCursor): RunLogLine[] {
  const fresh = lines.slice(overlapOf(cursor.tail, lines));
  cursor.tail = lines;
  return fresh;
}

interface LogStream {
  serviceId: string | undefined;
  cursor: LogCursor;
  controller: ReadableStreamDefaultController<RunLogLine>;
}

interface Held {
  entry: LauncherEnvironmentEntry;
  session: RunSession;
  listeners: Set<() => void>;
  streams: Set<LogStream>;
  ended: boolean;
}

function serviceOf(view: LauncherEnvironmentEntry['view']['services'][number]): RunService {
  return {
    id: view.id,
    state: SERVICE_STATE[view.state],
    previewable: view.url !== undefined,
    ...(view.url ? { url: view.url } : {}),
    ...(view.lastError ? { error: view.lastError.message } : {}),
  };
}

function createHeld(entry: LauncherEnvironmentEntry, transport: LauncherEnvironmentTransport): Held {
  const held: Held = { entry, listeners: new Set(), streams: new Set(), ended: false, session: undefined as unknown as RunSession };
  const run = (command: LauncherEnvironmentCommand, serviceId?: string) => (held.ended ? Promise.resolve() : transport.command(entry.id, command, serviceId));
  held.session = {
    targetId: 'launcher',
    services: () => held.entry.view.services.map(serviceOf),
    url: (serviceId) => held.entry.view.services.find((service) => service.id === serviceId)?.url,
    logs(serviceId) {
      const cursor: LogCursor = { tail: [] };
      let stream!: LogStream;
      return new ReadableStream<RunLogLine>({
        start(controller) {
          stream = { serviceId, cursor, controller };
          for (const line of takeNewLines(held.entry.logs ?? [], cursor)) if (!serviceId || line.serviceId === serviceId) controller.enqueue(line);
          if (held.ended) controller.close();
          else held.streams.add(stream);
        },
        cancel() { held.streams.delete(stream); },
      });
    },
    restart: (serviceId) => run('restart', serviceId),
    environment: () => (held.ended ? undefined : held.entry.view),
    stopService: (serviceId) => run('stopService', serviceId),
    startService: (serviceId) => run('startService', serviceId),
    stop: () => run('stopEnvironment'),
    stopped: () => held.ended,
    onState(listener) {
      held.listeners.add(listener);
      return () => { held.listeners.delete(listener); };
    },
  };
  return held;
}

function pushLogs(held: Held): void {
  for (const stream of held.streams) {
    for (const line of takeNewLines(held.entry.logs ?? [], stream.cursor)) {
      if (!stream.serviceId || line.serviceId === stream.serviceId) stream.controller.enqueue(line);
    }
  }
}

function end(held: Held): void {
  held.ended = true;
  for (const stream of held.streams) stream.controller.close();
  held.streams.clear();
  held.listeners.forEach((listener) => listener());
}

export interface LauncherEnvironmentSource extends EnvironmentSource {
  /** Replace what the host runs (one `environments.frame`). */
  receive(environments: readonly LauncherEnvironmentEntry[]): void;
  /** Ask the host for the current frame. */
  sync(): void;
}

export function createLauncherEnvironmentSource(transport: LauncherEnvironmentTransport): LauncherEnvironmentSource {
  const held = new Map<string, Held>();
  const listeners = new Set<() => void>();
  return {
    list: () => [...held.values()].filter((h) => !h.ended).map((h): LiveEnvironment => ({ key: `launcher:${h.entry.id}`, projectId: '', session: h.session })),
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    receive(environments) {
      const ids = new Set(environments.map((entry) => entry.id));
      for (const [id, h] of held) {
        if (ids.has(id)) continue;
        held.delete(id);
        end(h);
      }
      for (const entry of environments) {
        const existing = held.get(entry.id);
        if (existing) {
          existing.entry = entry;
          pushLogs(existing);
          existing.listeners.forEach((listener) => listener());
        } else {
          held.set(entry.id, createHeld(entry, transport));
        }
      }
      listeners.forEach((listener) => listener());
    },
    sync: () => transport.sync(),
  };
}
