/** The consolidated register is the last section, with one level-two heading per stage. */
export function roadmapGaps(markdown) {
  const start = markdown.search(/^## Consolidated Gap Register\b/m);
  if (start < 0) throw new Error('ROADMAP.md is missing the Consolidated Gap Register heading');
  return {
    text: markdown.slice(start),
    lineOffset: markdown.slice(0, start).split('\n').length - 1,
  };
}
