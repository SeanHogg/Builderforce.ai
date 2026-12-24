/**
 * syntax/syntaxFixtures.ts - per-language source fixtures for the tree-sitter front end's tests (tests only): one
 * implementation with renameable identifiers (the same shape as `testFixtures.ts`' JS one), an unrelated one, the file wrapper
 * the language needs, and how a copy is made a TEST unit (a marker, a name, or a test-file path). Rust, Python, Go, Java and C#
 * live here; the rest in `syntaxFixturesMore.ts`.
 */

import type { Names } from "../testFixtures.js";

export interface LanguageFixture {
  language: string;
  ext: string;
  /** The implementation; `extra` adds one statement near the end (a lightly edited copy). */
  impl(n: Names, extra?: boolean): string;
  /** An unrelated implementation of about the same size. */
  other(name: string): string;
  /** The units as one file (`tag` names a wrapper class, when the language needs one). */
  file?(units: readonly string[], tag: string): string;
  /** Makes a copy a test unit: a marker before it, a test name, or (when neither exists in-file) a test-file path. */
  asTest: { mark?: (unit: string) => string; rename?: (n: Names) => Names; path?: (path: string) => string };
}

const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** `test_summarize` / `testSummarize`: the name a test runner collects. */
export const snakeTest = (n: Names): Names => ({ ...n, fn: `test_${n.fn}` });
export const camelTest = (n: Names): Names => ({ ...n, fn: `test${cap(n.fn)}` });
export const prefixLines = (prefix: string) => (unit: string): string => prefix + unit;

const RUST: LanguageFixture = {
  language: "rust",
  ext: "rs",
  impl: (n, extra = false) => `pub fn ${n.fn}(${n.list}: &[Row], factor: u32) -> Summary {
    let mut ${n.out}: Vec<u32> = Vec::new();
    let mut ${n.skip} = 0;
    for ${n.item} in ${n.list}.iter() {
        if ${n.item}.active && ${n.item}.count > 0 {
            ${n.out}.push(${n.item}.count * factor);
        } else if ${n.item}.pending {
            ${n.skip} += 1;
        }
    }
    ${n.out}.sort();
    let mid = ${n.out}.len() / 2;
    let median = if ${n.out}.len() % 2 == 0 { (${n.out}[mid - 1] + ${n.out}[mid]) / 2 } else { ${n.out}[mid] };
    if median > 100 {
        log::warn!("large median {}", median);
    }
${extra ? "    let label = median.to_string();\n" : ""}    Summary { median, skipped: ${n.skip}, count: ${n.out}.len() }
}
`,
  other: (name) => `pub fn ${name}(text: &str, width: usize) -> String {
    let words: Vec<&str> = text.split(' ').collect();
    let mut line = String::new();
    let mut rows: Vec<String> = Vec::new();
    for word in words {
        if line.len() + word.len() > width {
            rows.push(line.trim().to_string());
            line.clear();
        }
        line.push_str(word);
        line.push(' ');
    }
    while rows.len() < 3 {
        rows.push(String::new());
    }
    let joined = rows.join("\\n");
    if joined.is_empty() { "empty".to_string() } else { joined }
}
`,
  asTest: { mark: prefixLines("#[test]\n") },
};

const PYTHON: LanguageFixture = {
  language: "python",
  ext: "py",
  impl: (n, extra = false) => `def ${n.fn}(${n.list}, factor):
    ${n.out} = []
    ${n.skip} = 0
    for ${n.item} in ${n.list}:
        if ${n.item}.active and ${n.item}.count > 0:
            ${n.out}.append(${n.item}.count * factor)
        elif ${n.item}.pending:
            ${n.skip} += 1
    ${n.out}.sort()
    mid = len(${n.out}) // 2
    if len(${n.out}) % 2 == 0:
        median = (${n.out}[mid - 1] + ${n.out}[mid]) / 2
    else:
        median = ${n.out}[mid]
    if median > 100:
        log.warning("large median %s", median)
${extra ? "    label = str(median)\n" : ""}    return {"median": median, "skipped": ${n.skip}, "count": len(${n.out})}
`,
  other: (name) => `def ${name}(text, width):
    words = text.split(" ")
    line = ""
    rows = []
    for word in words:
        if len(line + word) > width:
            rows.append(line.strip())
            line = ""
        line += word + " "
    while len(rows) < 3:
        rows.append("")
    joined = "\\n".join(rows)
    return joined if joined else "empty"
`,
  asTest: { rename: snakeTest },
};

const GO: LanguageFixture = {
  language: "go",
  ext: "go",
  impl: (n, extra = false) => `func ${n.fn}(${n.list} []Row, factor int) Summary {
	${n.out} := []int{}
	${n.skip} := 0
	for _, ${n.item} := range ${n.list} {
		if ${n.item}.Active && ${n.item}.Count > 0 {
			${n.out} = append(${n.out}, ${n.item}.Count*factor)
		} else if ${n.item}.Pending {
			${n.skip} += 1
		}
	}
	sort.Ints(${n.out})
	mid := len(${n.out}) / 2
	median := 0
	if len(${n.out})%2 == 0 {
		median = (${n.out}[mid-1] + ${n.out}[mid]) / 2
	} else {
		median = ${n.out}[mid]
	}
	if median > 100 {
		log.Printf("large median %d", median)
	}
${extra ? "\tlabel := fmt.Sprint(median)\n\t_ = label\n" : ""}	return Summary{Median: median, Skipped: ${n.skip}, Count: len(${n.out})}
}
`,
  other: (name) => `func ${name}(text string, width int) string {
	words := strings.Split(text, " ")
	line := ""
	rows := []string{}
	for _, word := range words {
		if len(line)+len(word) > width {
			rows = append(rows, strings.TrimSpace(line))
			line = ""
		}
		line += word + " "
	}
	for len(rows) < 3 {
		rows = append(rows, "")
	}
	joined := strings.Join(rows, "\\n")
	if joined == "" {
		return "empty"
	}
	return joined
}
`,
  file: (units) => `package p\n\n${units.join("\n")}`,
  // Go tests live in \`_test.go\` files, which the one test-path rule excludes.
  asTest: { path: (p) => p.replace(/\.go$/, "_test.go") },
};

const classWrap = (keyword: string) => (units: readonly string[], tag: string): string =>
  `${keyword} Box${tag}\n{\n${units.join("\n")}\n}\n`;

const JAVA: LanguageFixture = {
  language: "java",
  ext: "java",
  impl: (n, extra = false) => `    public Summary ${n.fn}(List<Row> ${n.list}, int factor) {
        List<Integer> ${n.out} = new ArrayList<>();
        int ${n.skip} = 0;
        for (Row ${n.item} : ${n.list}) {
            if (${n.item}.active && ${n.item}.count > 0) {
                ${n.out}.add(${n.item}.count * factor);
            } else if (${n.item}.pending) {
                ${n.skip} += 1;
            }
        }
        Collections.sort(${n.out});
        int mid = ${n.out}.size() / 2;
        int median;
        if (${n.out}.size() % 2 == 0) {
            median = (${n.out}.get(mid - 1) + ${n.out}.get(mid)) / 2;
        } else {
            median = ${n.out}.get(mid);
        }
        if (median > 100) {
            log.warn("large median " + median);
        }
${extra ? "        String label = String.valueOf(median);\n" : ""}        return new Summary(median, ${n.skip}, ${n.out}.size());
    }
`,
  other: (name) => `    public String ${name}(String text, int width) {
        String[] words = text.split(" ");
        StringBuilder line = new StringBuilder();
        List<String> rows = new ArrayList<>();
        for (String word : words) {
            if (line.length() + word.length() > width) {
                rows.add(line.toString().trim());
                line.setLength(0);
            }
            line.append(word).append(" ");
        }
        while (rows.size() < 3) {
            rows.add("");
        }
        String joined = String.join("\\n", rows);
        return joined.isEmpty() ? "empty" : joined;
    }
`,
  file: classWrap("class"),
  asTest: { mark: prefixLines("    @Test\n") },
};

const CSHARP: LanguageFixture = {
  language: "c_sharp",
  ext: "cs",
  impl: (n, extra = false) => `    public Summary ${n.fn}(List<Row> ${n.list}, int factor)
    {
        var ${n.out} = new List<int>();
        var ${n.skip} = 0;
        foreach (var ${n.item} in ${n.list})
        {
            if (${n.item}.Active && ${n.item}.Count > 0)
            {
                ${n.out}.Add(${n.item}.Count * factor);
            }
            else if (${n.item}.Pending)
            {
                ${n.skip} += 1;
            }
        }
        ${n.out}.Sort();
        var mid = ${n.out}.Count / 2;
        var median = ${n.out}.Count % 2 == 0 ? (${n.out}[mid - 1] + ${n.out}[mid]) / 2 : ${n.out}[mid];
        if (median > 100)
        {
            Log.Warn("large median " + median);
        }
${extra ? "        var label = median.ToString();\n" : ""}        return new Summary(median, ${n.skip}, ${n.out}.Count);
    }
`,
  other: (name) => `    public string ${name}(string text, int width)
    {
        var words = text.Split(' ');
        var line = "";
        var rows = new List<string>();
        foreach (var word in words)
        {
            if (line.Length + word.Length > width)
            {
                rows.Add(line.Trim());
                line = "";
            }
            line += word + " ";
        }
        while (rows.Count < 3)
        {
            rows.Add("");
        }
        var joined = string.Join("\\n", rows);
        return joined.Length > 0 ? joined : "empty";
    }
`,
  file: classWrap("class"),
  asTest: { mark: prefixLines("    [Fact]\n") },
};

export const FIXTURES_A: readonly LanguageFixture[] = [RUST, PYTHON, GO, JAVA, CSHARP];
