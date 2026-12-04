/** How to start a process: the file to execute and its argv, with the Windows flag the argv needs. */
export interface SpawnSpec {
  file: string;
  args: string[];
  /** Set when `args` is already a command line cmd.exe parses itself, so Node must not re-quote it. */
  windowsVerbatimArguments?: boolean;
}

/** Characters a cmd.exe argument can carry bare. */
const BARE_ARGUMENT = /^[\w@+=:,./\\-]+$/;
/** What cannot be passed to cmd.exe safely at all: it expands `%VAR%` and parses `"` itself, even inside quotes. */
const UNQUOTABLE = /["%\r\n]/;

/** An argument as cmd.exe reads it; throws for one that cannot be quoted safely (a quote, a percent sign, a line break). */
export function quoteForCmd(argument: string): string {
  if (UNQUOTABLE.test(argument)) throw new Error(`The argument ${JSON.stringify(argument)} cannot be passed through cmd.exe safely.`);
  return BARE_ARGUMENT.test(argument) ? argument : `"${argument}"`;
}

const CMD_SCRIPT = /\.(cmd|bat)$/i;

/**
 * The spawn for a resolved command. Node refuses to start a `.cmd` / `.bat` with `shell: false` (EINVAL), and npm-installed CLIs
 * on Windows are exactly those, so they run through `cmd.exe /d /s /c "<command line>"` with the line quoted by {@link quoteForCmd}.
 * Anything else is spawned directly.
 */
export function spawnSpec(resolvedPath: string, args: readonly string[], platform: NodeJS.Platform, comSpec?: string): SpawnSpec {
  if (platform !== "win32" || !CMD_SCRIPT.test(resolvedPath)) return { file: resolvedPath, args: [...args] };
  // /s strips the outer quotes only: the line inside keeps each argument's own.
  const line = [resolvedPath, ...args].map(quoteForCmd).join(" ");
  return { file: comSpec || "cmd.exe", args: ["/d", "/s", "/c", `"${line}"`], windowsVerbatimArguments: true };
}
