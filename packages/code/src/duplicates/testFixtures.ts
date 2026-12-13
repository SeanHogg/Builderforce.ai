/** Source fixtures shared by the duplicate-detector tests: one implementation with renameable identifiers, and an unrelated one. */

export interface Names { fn: string; list: string; item: string; out: string; skip: string }

export const NAMES_A: Names = { fn: "summarize", list: "rows", item: "row", out: "kept", skip: "skipped" };
export const NAMES_B: Names = { fn: "collapse", list: "entries", item: "entry", out: "values", skip: "ignored" };

/** The statements of the implementation, from the first local to the return (no header, no closing brace). */
function implBody(n: Names, extra: boolean): string[] {
  return [
    `  const ${n.out}: number[] = [];`,
    `  let ${n.skip} = 0;`,
    `  for (const ${n.item} of ${n.list}) {`,
    `    if (${n.item}.active && ${n.item}.count > 0) {`,
    `      ${n.out}.push(${n.item}.count * factor);`,
    `    } else if (${n.item}.pending) {`,
    `      ${n.skip} += 1;`,
    `    }`,
    `  }`,
    `  const sorted = ${n.out}.sort((p, q) => p - q);`,
    `  const mid = Math.floor(sorted.length / 2);`,
    `  let median = 0;`,
    `  if (sorted.length % 2 === 0) {`,
    `    median = (sorted[mid - 1] + sorted[mid]) / 2;`,
    `  } else {`,
    `    median = sorted[mid];`,
    `  }`,
    `  try {`,
    `    await store.save(median, ${n.skip});`,
    `  } catch (err) {`,
    `    log.error(err);`,
    `    throw err;`,
    `  }`,
    ...(extra ? [`  const label = String(median);`] : []),
    `  return { median, skipped: ${n.skip}, count: sorted.length };`,
  ];
}

/**
 * One implementation of well over the token floor. `extra` adds one statement at the end (a rewritten near-copy);
 * `earlyParam` inserts a parameter into the signature (an EARLY edit that shifts every positional placeholder after it).
 */
export function impl(n: Names, extra = false, earlyParam = false): string {
  const params = `${n.list}: Row[], ${earlyParam ? "limit: number, " : ""}factor: number`;
  const lines = [`export async function ${n.fn}(${params}): Promise<Result> {`, ...implBody(n, extra), `}`];
  return lines.join("\n") + "\n";
}

/**
 * The same implementation with its closing try/catch replaced by a different block of about the same size: a copy that
 * shares most but not all of its shingles with {@link impl} (alike, yet not near).
 */
export function implMid(n: Names): string {
  const body = implBody(n, false);
  const at = body.findIndex((line) => line.trim() === "try {");
  const end = body.findIndex((line, i) => i > at && line === "  }" && body[i - 1]!.trim() === "throw err;");
  const replacement = [
    `  const report = { median, skipped: ${n.skip}, total: sorted.length };`,
    `  if (report.total > limit) {`,
    `    metrics.warn(report);`,
    `    cache.put(report.median, report);`,
    `  }`,
  ];
  const lines = [`export async function ${n.fn}(${n.list}: Row[], factor: number): Promise<Result> {`,
    ...body.slice(0, at), ...replacement, ...body.slice(end + 1), `}`];
  return lines.join("\n") + "\n";
}

/** A class whose one method is the implementation, exported under `className`. */
export function classImpl(className: string, n: Names): string {
  const lines = [`export class ${className} {`, `  async ${n.fn}(${n.list}: Row[], factor: number) {`, ...implBody(n, false), `  }`, `}`];
  return lines.join("\n") + "\n";
}

/** An unrelated implementation of about the same size, under the given exported name. */
export function other(name: string): string {
  const lines = [
    `export function ${name}(text: string, width: number): string {`,
    `  const words = text.split(" ");`,
    `  let line = "";`,
    `  const rows: string[] = [];`,
    `  words.forEach((word) => {`,
    `    if ((line + word).length > width) {`,
    `      rows.push(line.trim());`,
    `      line = "";`,
    `    }`,
    `    line += word + " ";`,
    `  });`,
    `  while (rows.length < 3) {`,
    `    rows.push("");`,
    `  }`,
    `  const joined = rows.map((r, i) => i + ": " + r).join("\\n");`,
    `  return joined.length > 0 ? joined : "empty";`,
    `}`,
  ];
  return lines.join("\n") + "\n";
}
