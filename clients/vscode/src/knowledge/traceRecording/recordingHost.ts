/**
 * The ONE {@link TraceRecording} of the extension. Created at activation and disposed with the extension, never with a
 * panel: the Knowledge bridge is per panel, and a recording must survive its panel closing (and not run twice when a second
 * panel opens). Bridges reach it through {@link activeTraceRecording} and subscribe to its changes.
 */

import type * as vscode from "vscode";
import { TraceRecording } from "./traceRecording";
import { vscodeRecordingPorts } from "./vscodeRecordingPorts";

let active: TraceRecording | undefined;

/** The recording of this window; undefined before activation. */
export const activeTraceRecording = (): TraceRecording | undefined => active;

/** Starts it (adopting a recording task a previous extension host left running); the returned disposable ends it. */
export function startTraceRecording(ctx: vscode.ExtensionContext): vscode.Disposable {
  const recording = new TraceRecording(vscodeRecordingPorts(ctx));
  active = recording;
  return {
    dispose: () => {
      recording.dispose();
      if (active === recording) active = undefined;
    },
  };
}
