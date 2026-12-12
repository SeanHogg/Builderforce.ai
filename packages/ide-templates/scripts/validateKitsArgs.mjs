// The argument handling of `validate-kits.mjs`, importable (and unit-tested) on its own.

/** `[--kit <name>] [--keep] [--interactive] [--out <dir>]`; throws on an unknown argument or a missing value. */
export function parseArgs(argv) {
  const args = { kit: 'all', keep: false, interactive: false, out: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--keep') args.keep = true;
    else if (arg === '--interactive') args.interactive = true;
    else if (arg === '--kit' || arg === '--out') {
      const value = argv[++i];
      if (!value) throw new Error(`${arg} needs a value`);
      args[arg.slice(2)] = value;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

/** Double-quotes one argument for the shell `pnpm` (a .cmd on Windows) runs in; refuses anything that could break out. */
export function shellQuote(value) {
  if (/["\r\n%^&|<>`$]/.test(value)) throw new Error(`Unsafe argument for the shell: ${value}`);
  return `"${value}"`;
}
