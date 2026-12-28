import { readFile } from 'node:fs/promises';
import { hasGeneratedLine } from '../paths.mjs';

/** Load concurrently, then reduce in walker order. Global rules see all source trees. */
export async function readSnapshot(files, stats, jobs = 1) {
  if (!Number.isSafeInteger(jobs) || jobs < 1) throw new RangeError('Expected a positive integer for --jobs');
  const contents = new Array(files.length);
  let next = 0;
  async function load() {
    while (next < files.length) {
      const index = next++;
      let text;
      try {
        text = await readFile(files[index].full, 'utf8');
      } catch {
        stats.unreadable++;
        continue;
      }
      if (!files[index].support && hasGeneratedLine(text)) stats.generated++;
      else contents[index] = text;
    }
  }
  const readers = Math.min(64, jobs, files.length);
  await Promise.all(Array.from({ length: readers }, load));
  const texts = new Map();
  contents.forEach((text, i) => texts.set(files[i].rel, text));
  return { texts, readers };
}
