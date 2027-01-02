// Builds agent-world-voice.html: the current Agent World prototype (agent-world-systems.src.html) plus the voice design in this folder.
// The base is never copied. Each patch names the one place it goes, and the build stops if the base no longer has it.
// Run from anywhere: node .builderforce/design/agent-world-voice/build.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), design = join(here, '..');
const part = (name) => readFileSync(join(here, name), 'utf8');
let page = readFileSync(join(design, 'agent-world-systems.src.html'), 'utf8').replaceAll('\r\n', '\n');
function patch(anchor, text) {
  const n = page.split(anchor).length - 1;
  if (n !== 1) throw new Error(`expected this once in the base, found ${n}: ${anchor}`);
  page = page.replace(anchor, () => text);
}
const before = (anchor, text) => patch(anchor, text + anchor), after = (anchor, text) => patch(anchor, anchor + text);

// the world: a Meetings place, the Voice agent, and a meeting that stands on the ground
before('GO.island=route;raiseTowns()', part('world.js') + '\n');
patch('  const MODELS = {\n    db(h)', '  const MODELS = {\n' + part('building.js') + '    db(h)');
before("if(['Dataset','Table','Spreadsheet','Repository','Knowledge'].includes(type)){", part('table.js').trim() + 'else ');
after('\nplacePins();', 'voiceTick(now);');
after('  const d = { ', 'voice:voiceState(), ');
after('const FROM_WINDOW = {\n', '  voice:(m) => voiceStep(m),\n');
patch('  const t = townOf(p.town), rows = p.rows.map(', '  el.style.cssText = hue(colorOf(p)); const t = townOf(p.town), rows = p.rows.map('); // the open place has its town's colour
patch("?'picked':solo?'alone':''", "?'picked':solo&&o.kind!=='Meeting'?'alone':''"); // a meeting is not a stray object
// Meetings has one home now, so the Workforce tab goes
patch('"go:make/workforce/meetings"', '"go:make/meetings/today"');
patch('"Make Town, Workforce, Meetings"', '"Make Town, Meetings"');
// the window around it: BuilderForce Desktop first, the story bar, the call window and the capture bar
after('/* ===== THE HOST WINDOW (shell): VS Code or Synapse around the World. The World is a webview: an iframe of this same file. ===== */\n', part('shell.css'));
patch('<button data-sh="host:synapse">Synapse</button>', '<button data-sh="host:synapse">BuilderForce Desktop</button>');
patch("st.host === 'synapse' ? 'Synapse' :", "st.host === 'synapse' ? 'BuilderForce Desktop' :");
patch("const st = { host: 'vscode',", "const st = { host: 'synapse',");
after('<button data-sh="theme">Light / dark</button>\n  </div>', '\n' + part('story.html').trim());
patch('<div class="wb">main · builderforce-shop</div>', '<div class="wb"><span>main · builderforce-shop</span><button id="wbVoice" data-sh="step:world" hidden></button></div>');
patch("(k === 'you' ? `<div class=\"you\">${esc(t)}</div>`", "(k === 'vx' ? t : k === 'you' ? `<div class=\"you\">${esc(t)}</div>`");
patch('const h = chatHtml();', 'voiceShell(); const h = chatHtml() + voiceChat();');
after('  function say(q) { ', 'if (voiceAsk(q)) return; ');
before('  loadWorld(); render();\n})();', part('shell.js'));

const name = 'agent-world-voice', src = join(design, name + '.src.html');
writeFileSync(src, page);
try { execFileSync(process.execPath, [join(design, 'build-code-visualizer.mjs'), name], { stdio: 'inherit' }); } finally { rmSync(src); }
