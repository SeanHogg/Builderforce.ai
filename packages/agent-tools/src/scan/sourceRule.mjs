/** A rule over individual source files. File filters and exemptions belong to the owner. */
export function sourceRule(id, targets, accepts, inspect) {
  return {
    id, targets, scope: 'repo', accepts,
    run(texts) {
      const findings = [];
      for (const [file, text] of texts) {
        if (!accepts(file)) continue;
        const report = (line, message, key) => findings.push({ file, line, message, ...(key ? { key } : {}) });
        inspect(file, text, report);
      }
      return findings;
    },
  };
}
