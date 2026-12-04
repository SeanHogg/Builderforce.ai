// Builds the single-file prototype: inlines three.js into code-visualizer.src.html.
// Run from anywhere: node Builderforce.ai/.builderforce/design/build-code-visualizer.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const three = join(here, '..', '..', 'packages', 'knowledge-graph-view', 'node_modules', 'three', 'build');
const safe = (name) => {
  const text = readFileSync(join(three, name), 'utf8');
  if (text.includes('</script') || text.includes('<!--')) throw new Error(name + ' contains a sequence that would end the script tag');
  return text;
};
const name = process.argv[2] || 'code-visualizer';   // e.g. node build-code-visualizer.mjs code-visualizer-next
const src = readFileSync(join(here, name + '.src.html'), 'utf8');
const parts = src.split('/*__THREE_CORE__*/');
const tail = parts[1].split('/*__THREE_MODULE__*/');
if (parts.length !== 2 || tail.length !== 2) throw new Error('placeholders not found exactly once');
const out = parts[0] + safe('three.core.min.js') + tail[0] + safe('three.module.min.js') + tail[1];
writeFileSync(join(here, name + '.html'), out);
console.log('wrote ' + name + '.html', Math.round(out.length / 1024) + ' KB');
