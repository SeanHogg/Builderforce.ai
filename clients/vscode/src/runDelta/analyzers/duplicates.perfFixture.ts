/**
 * The generated multi-language tree `duplicates.perfBudget.test.ts` measures: per language, a few files of functions well over the
 * detector's minimum unit size, every function body shared by two files under different names (so each language yields findings),
 * plus one unique function per file. Pure text, held in memory: no disk, no git.
 */

type Body = (name: string, seed: number) => string;

const rust: Body = (name, seed) => `pub fn ${name}(rows: &[u32], factor: u32) -> u32 {
    let mut total = ${seed};
    for row in rows.iter() {
        if *row > factor { total += row * factor; } else if *row == 0 { total -= 1; } else { total += ${seed} + 1; }
    }
    let average = if rows.is_empty() { 0 } else { total / rows.len() as u32 };
    average * 100 + factor * rows.len() as u32 - total
}
`;

const python: Body = (name, seed) => `def ${name}(rows, factor):
    total = ${seed}
    for row in rows:
        if row > factor:
            total += row * factor
        elif row == 0:
            total -= 1
        else:
            total += ${seed} + 1
    average = 0 if not rows else total // len(rows)
    return average * 100 + factor * len(rows) - total
`;

const go: Body = (name, seed) => `func ${name}(rows []int, factor int) int {
	total := ${seed}
	for _, row := range rows {
		if row > factor { total += row * factor } else if row == 0 { total -= 1 } else { total += ${seed} + 1 }
	}
	average := 0
	if len(rows) > 0 { average = total / len(rows) }
	return average*100 + factor*len(rows) - total
}
`;

const cLike: Body = (name, seed) => `int ${name}(const int *rows, int count, int factor) {
    int total = ${seed};
    for (int i = 0; i < count; i++) {
        if (rows[i] > factor) { total += rows[i] * factor; } else if (rows[i] == 0) { total -= 1; } else { total += ${seed} + 1; }
    }
    int average = count == 0 ? 0 : total / count;
    return average * 100 + factor * count - total;
}
`;

const ts: Body = (name, seed) => `export function ${name}(rows: number[], factor: number): number {
  let total = ${seed};
  for (const row of rows) {
    if (row > factor) { total += row * factor; } else if (row === 0) { total -= 1; } else { total += ${seed} + 1; }
  }
  const average = rows.length === 0 ? 0 : Math.floor(total / rows.length);
  return average * 100 + factor * rows.length - total;
}
`;

const LANGUAGES: ReadonlyArray<{ dir: string; ext: string; body: Body; header?: string; namespace?: boolean }> = [
  { dir: "rust/src", ext: "rs", body: rust },
  { dir: "py", ext: "py", body: python },
  { dir: "go", ext: "go", body: go, header: "package app\n\n" },
  { dir: "c", ext: "c", body: cLike, header: "#include <stddef.h>\n\n" },
  { dir: "cpp", ext: "cpp", body: cLike, header: "#include <vector>\n\n", namespace: true },
  { dir: "ts", ext: "ts", body: ts },
];

/** Files per language; six languages, so {@link multiLanguageTree} holds 6 × this many source files. */
export const FILES_PER_LANGUAGE = 7;

/** The tree: path → text, plus a root manifest so the measured scope is the whole tree. */
export function multiLanguageTree(): Record<string, string> {
  const files: Record<string, string> = { "package.json": "{\"name\":\"perf-fixture\"}\n" };
  for (const { dir, ext, body, header = "", namespace } of LANGUAGES) {
    for (let i = 0; i < FILES_PER_LANGUAGE; i++) {
      // File i shares body (i % 3) with file i + 3: the same seed under a different name is a duplicate pair.
      const shared = body(`shared_${ext}_${i}`, i % 3);
      const unique = body(`unique_${ext}_${i}`, 100 + i).replace(/factor/g, `factor${i}`).replace(/total/g, `acc${i}`);
      const text = `${shared}\n${unique}\n${body(`extra_${ext}_${i}`, 200 + i * 7)}`;
      files[`${dir}/file${i}.${ext}`] = header + (namespace ? `namespace perf${i} {\n${text}}\n` : text);
    }
  }
  return files;
}
