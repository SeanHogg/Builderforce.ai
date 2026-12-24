/** syntax/syntaxFixturesMore.ts - the PHP, Ruby, Kotlin, Swift, C and C++ fixtures of `syntaxFixtures.ts` (tests only). */

import { prefixLines, type LanguageFixture } from "./syntaxFixtures.js";

const PHP: LanguageFixture = {
  language: "php",
  ext: "php",
  impl: (n, extra = false) => `function ${n.fn}(array $${n.list}, int $factor): array {
    $${n.out} = [];
    $${n.skip} = 0;
    foreach ($${n.list} as $${n.item}) {
        if ($${n.item}->active && $${n.item}->count > 0) {
            $${n.out}[] = $${n.item}->count * $factor;
        } elseif ($${n.item}->pending) {
            $${n.skip} += 1;
        }
    }
    sort($${n.out});
    $mid = intdiv(count($${n.out}), 2);
    if (count($${n.out}) % 2 === 0) {
        $median = ($${n.out}[$mid - 1] + $${n.out}[$mid]) / 2;
    } else {
        $median = $${n.out}[$mid];
    }
    if ($median > 100) {
        error_log("large median " . $median);
    }
${extra ? "    $label = strval($median);\n" : ""}    return ['median' => $median, 'skipped' => $${n.skip}, 'count' => count($${n.out})];
}
`,
  other: (name) => `function ${name}(string $text, int $width): string {
    $words = explode(" ", $text);
    $line = "";
    $rows = [];
    foreach ($words as $word) {
        if (strlen($line . $word) > $width) {
            $rows[] = trim($line);
            $line = "";
        }
        $line .= $word . " ";
    }
    while (count($rows) < 3) {
        $rows[] = "";
    }
    $joined = implode("\\n", $rows);
    return $joined !== "" ? $joined : "empty";
}
`,
  file: (units) => `<?php\n\n${units.join("\n")}`,
  asTest: { mark: prefixLines("/** @test */\n") },
};

const RUBY: LanguageFixture = {
  language: "ruby",
  ext: "rb",
  impl: (n, extra = false) => `def ${n.fn}(${n.list}, factor)
  ${n.out} = []
  ${n.skip} = 0
  ${n.list}.each do |${n.item}|
    if ${n.item}.active && ${n.item}.count > 0
      ${n.out} << ${n.item}.count * factor
    elsif ${n.item}.pending
      ${n.skip} += 1
    end
  end
  ${n.out}.sort!
  mid = ${n.out}.length / 2
  median = if ${n.out}.length.even?
    (${n.out}[mid - 1] + ${n.out}[mid]) / 2
  else
    ${n.out}[mid]
  end
  if median > 100
    logger.warn("large median #{median}")
  end
${extra ? "  label = median.to_s\n" : ""}  return median, ${n.skip}, ${n.out}.length
end
`,
  other: (name) => `def ${name}(text, width)
  words = text.split(" ")
  line = ""
  rows = []
  words.each do |word|
    if (line + word).length > width
      rows << line.strip
      line = ""
    end
    line += word + " "
  end
  rows << "" while rows.length < 3
  joined = rows.join("\\n")
  joined.empty? ? "empty" : joined
end
`,
  asTest: { path: (p) => p.replace(/\.rb$/, "_test.rb") },
};

const KOTLIN: LanguageFixture = {
  language: "kotlin",
  ext: "kt",
  impl: (n, extra = false) => `fun ${n.fn}(${n.list}: List<Row>, factor: Int): Summary {
    val ${n.out} = mutableListOf<Int>()
    var ${n.skip} = 0
    for (${n.item} in ${n.list}) {
        if (${n.item}.active && ${n.item}.count > 0) {
            ${n.out}.add(${n.item}.count * factor)
        } else if (${n.item}.pending) {
            ${n.skip} += 1
        }
    }
    ${n.out}.sort()
    val mid = ${n.out}.size / 2
    val median = if (${n.out}.size % 2 == 0) (${n.out}[mid - 1] + ${n.out}[mid]) / 2 else ${n.out}[mid]
    if (median > 100) {
        log.warn("large median $median")
    }
${extra ? "    val label = median.toString()\n" : ""}    return Summary(median, ${n.skip}, ${n.out}.size)
}
`,
  other: (name) => `fun ${name}(text: String, width: Int): String {
    val words = text.split(" ")
    var line = ""
    val rows = mutableListOf<String>()
    for (word in words) {
        if ((line + word).length > width) {
            rows.add(line.trim())
            line = ""
        }
        line += word + " "
    }
    while (rows.size < 3) {
        rows.add("")
    }
    val joined = rows.joinToString("\\n")
    return if (joined.isNotEmpty()) joined else "empty"
}
`,
  asTest: { mark: prefixLines("@Test\n") },
};

const SWIFT: LanguageFixture = {
  language: "swift",
  ext: "swift",
  impl: (n, extra = false) => `func ${n.fn}(${n.list}: [Row], factor: Int) -> Summary {
    var ${n.out}: [Int] = []
    var ${n.skip} = 0
    for ${n.item} in ${n.list} {
        if ${n.item}.active && ${n.item}.count > 0 {
            ${n.out}.append(${n.item}.count * factor)
        } else if ${n.item}.pending {
            ${n.skip} += 1
        }
    }
    ${n.out}.sort()
    let mid = ${n.out}.count / 2
    var median = 0
    if ${n.out}.count % 2 == 0 {
        median = (${n.out}[mid - 1] + ${n.out}[mid]) / 2
    } else {
        median = ${n.out}[mid]
    }
    if median > 100 {
        print("large median \\(median)")
    }
${extra ? "    let label = String(median)\n" : ""}    return Summary(median: median, skipped: ${n.skip}, count: ${n.out}.count)
}
`,
  other: (name) => `func ${name}(text: String, width: Int) -> String {
    let words = text.split(separator: " ")
    var line = ""
    var rows: [String] = []
    for word in words {
        if line.count + word.count > width {
            rows.append(line.trimmingCharacters(in: .whitespaces))
            line = ""
        }
        line += word + " "
    }
    while rows.count < 3 {
        rows.append("")
    }
    let joined = rows.joined(separator: "\\n")
    return joined.isEmpty ? "empty" : joined
}
`,
  asTest: { path: (p) => p.replace(/\.swift$/, "Tests.swift") },
};

const C: LanguageFixture = {
  language: "c",
  ext: "c",
  impl: (n, extra = false) => `struct summary ${n.fn}(const struct row *${n.list}, int n, int factor) {
    int ${n.out}[256];
    int kept_count = 0;
    int ${n.skip} = 0;
    for (int i = 0; i < n; i++) {
        const struct row *${n.item} = &${n.list}[i];
        if (${n.item}->active && ${n.item}->count > 0) {
            ${n.out}[kept_count++] = ${n.item}->count * factor;
        } else if (${n.item}->pending) {
            ${n.skip} += 1;
        }
    }
    qsort(${n.out}, kept_count, sizeof(int), compare_ints);
    int mid = kept_count / 2;
    int median = kept_count % 2 == 0 ? (${n.out}[mid - 1] + ${n.out}[mid]) / 2 : ${n.out}[mid];
    if (median > 100) {
        fprintf(stderr, "large median %d\\n", median);
    }
${extra ? "    int label = median * 2;\n" : ""}    struct summary result = { median, ${n.skip}, kept_count };
    return result;
}
`,
  other: (name) => `int ${name}(const char *text, int width, char *out) {
    int line = 0;
    int rows = 0;
    for (const char *p = text; *p; p++) {
        if (*p == ' ' && line > width) {
            out[rows * 80 + line] = '\\0';
            rows++;
            line = 0;
            continue;
        }
        out[rows * 80 + line] = *p;
        line++;
    }
    while (rows < 3) {
        out[rows * 80] = '\\0';
        rows++;
    }
    return rows > 0 ? rows : -1;
}
`,
  asTest: { path: (p) => p.replace(/\.c$/, "_test.c") },
};

const CPP: LanguageFixture = {
  language: "cpp",
  ext: "cpp",
  impl: (n, extra = false) => `Summary ${n.fn}(const std::vector<Row>& ${n.list}, int factor) {
    std::vector<int> ${n.out};
    int ${n.skip} = 0;
    for (const auto& ${n.item} : ${n.list}) {
        if (${n.item}.active && ${n.item}.count > 0) {
            ${n.out}.push_back(${n.item}.count * factor);
        } else if (${n.item}.pending) {
            ${n.skip} += 1;
        }
    }
    std::sort(${n.out}.begin(), ${n.out}.end());
    const auto mid = ${n.out}.size() / 2;
    const int median = ${n.out}.size() % 2 == 0 ? (${n.out}[mid - 1] + ${n.out}[mid]) / 2 : ${n.out}[mid];
    if (median > 100) {
        std::cerr << "large median " << median << std::endl;
    }
${extra ? "    const auto label = std::to_string(median);\n" : ""}    return Summary{median, ${n.skip}, static_cast<int>(${n.out}.size())};
}
`,
  other: (name) => `std::string ${name}(const std::string& text, std::size_t width) {
    std::istringstream words(text);
    std::string word;
    std::string line;
    std::vector<std::string> rows;
    while (words >> word) {
        if (line.size() + word.size() > width) {
            rows.push_back(line);
            line.clear();
        }
        line += word + " ";
    }
    while (rows.size() < 3) {
        rows.push_back("");
    }
    std::string joined;
    for (const auto& row : rows) joined += row + "\\n";
    return joined.empty() ? "empty" : joined;
}
`,
  asTest: { path: (p) => p.replace(/\.cpp$/, "_test.cpp") },
};

export const FIXTURES_B: readonly LanguageFixture[] = [PHP, RUBY, KOTLIN, SWIFT, C, CPP];
