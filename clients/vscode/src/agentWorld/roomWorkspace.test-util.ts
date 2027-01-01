import { vi } from "vitest";

/**
 * A VS Code with one open folder (`/ws`) whose files are in memory, as far as the World room's host uses it. Use it as
 * `vi.mock("vscode", async () => (await import("./roomWorkspace.test-util")).vscodeModule)`.
 */

/** What is on disk, and the paths that cannot be written. */
export const disk = { files: new Map<string, Uint8Array>(), refused: new Set<string>() };

/** What the person was told. */
export const told = {
  warning: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
  information: vi.fn(async (..._args: unknown[]): Promise<string | undefined> => undefined),
};

interface SaveDialog { defaultUri?: { path: string } }
/** The save dialog; cancelled unless a test answers it. */
export const saveDialog = vi.fn(async (_options: SaveDialog): Promise<{ path: string } | undefined> => undefined);

export function resetWorkspace(): void {
  disk.files.clear();
  disk.refused.clear();
  for (const fn of [told.warning, told.information, saveDialog]) fn.mockClear();
}

class FileSystemError extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

function bytesOf(path: string): Uint8Array {
  const bytes = disk.files.get(path);
  if (!bytes) throw new FileSystemError(`${path} not found`, "FileNotFound");
  return bytes;
}

export const vscodeModule = {
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)])) },
  Uri: { joinPath: (base: { path: string }, ...parts: string[]) => ({ path: [base.path, ...parts].join("/") }) },
  FileSystemError,
  workspace: {
    workspaceFolders: [{ uri: { path: "/ws" } }],
    fs: {
      stat: async ({ path }: { path: string }) => ({ size: bytesOf(path).length }),
      readFile: async ({ path }: { path: string }) => bytesOf(path),
      writeFile: async ({ path }: { path: string }, bytes: Uint8Array) => {
        if (disk.refused.has(path)) throw new Error("disk full");
        disk.files.set(path, bytes);
      },
      rename: async (from: { path: string }, to: { path: string }) => {
        if (disk.refused.has(to.path)) throw new Error("disk full");
        disk.files.set(to.path, bytesOf(from.path));
        disk.files.delete(from.path);
      },
      delete: async ({ path }: { path: string }) => { bytesOf(path); disk.files.delete(path); },
      createDirectory: async () => undefined,
    },
  },
  window: { showWarningMessage: told.warning, showInformationMessage: told.information, showSaveDialog: saveDialog },
};
