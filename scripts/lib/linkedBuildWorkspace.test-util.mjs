/**
 * A small real workspace in a temp directory for the tests of `scripts/ensure-linked-builds.mjs`: the real scripts are
 * copied in, and the packages `base` and `ui` (which links `base`) have a fake `build` that stops at each of its steps
 * until the test answers it over a socket. Nothing here waits for time to pass, so every interleaving is exact.
 *
 * A build's steps, in order: `start` (nothing read yet), `cleaned` (its source is read and its dist is emptied, as tsup's
 * `clean` leaves it: dot files stay), `emitted` (the dist is complete). A dependent reads its link's declarations between
 * `cleaned` and `emitted`.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../..', import.meta.url));

const FAKE_BUILD = `
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { createInterface } from 'node:readline';
const [pkg, link] = process.argv.slice(2);
const socket = connect(Number(process.env.BUILD_SIGNAL_PORT), '127.0.0.1');
const replies = createInterface({ input: socket })[Symbol.asyncIterator]();
async function step(event) {
  socket.write(JSON.stringify({ pkg, event }) + '\\n');
  const { value, done } = await replies.next();
  if (done) process.exit(1);
  return JSON.parse(value);
}
const { fail } = await step('start');
const source = readFileSync('src/index.ts', 'utf8');
mkdirSync('dist', { recursive: true });
for (const name of readdirSync('dist')) if (!name.startsWith('.')) unlinkSync('dist/' + name);
await step('cleaned');
// A build that cannot write its output dies here. Not \`console.log\`: it ignores a failed write.
await new Promise((written, failed) => process.stdout.write('emitting ' + pkg + '\\n', (error) => (error ? failed(error) : written())));
const declared = link && '../' + link + '/dist/index.d.ts';
const types = declared ? (existsSync(declared) ? readFileSync(declared, 'utf8') : 'MISSING') : 'none';
writeFileSync('dist/index.js', pkg + ' source=' + source + ' link=' + types);
writeFileSync('dist/index.d.ts', 'types of ' + source);
await step('emitted');
socket.end();
process.exitCode = fail ? 1 : 0;
`;

/** Every script the real one imports, and nothing else of the repo. */
function copyScripts(root) {
  const lib = readdirSync(join(repo, 'scripts', 'lib')).filter((name) => name.endsWith('.mjs') && !/\.test(-util)?\.mjs$/.test(name));
  const files = [
    'scripts/ensure-linked-builds.mjs', 'scripts/linkedPackages.mjs', 'scripts/sourcePackages.mjs',
    ...lib.map((name) => `scripts/lib/${name}`),
    'packages/code/src/walk/glob.ts',
    // The scripts/lib compatibility exports now reach the shared scanner in agent-tools.
    ...['paths', 'estree', 'node/collectSourceFiles', 'node/skipDirs', 'node/oxcParse']
      .map((name) => `packages/agent-tools/src/scan/${name}.mjs`),
  ];
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    copyFileSync(join(repo, file), join(root, file));
  }
}

/**
 * @param {import('node:test').TestContext} t  Everything is stopped and removed when this test ends.
 * @param {(step: { pkg: string, event: 'start' | 'cleaned' | 'emitted', nth: number }) => unknown} [answer]
 *   Called at each step of each build (`nth`: the how-manieth build of that package); the build goes on when it settles.
 *   A `start` answered with `{ fail: true }` makes that build exit 1 after it emitted.
 * @param {{ installed?: boolean }} [options]  `installed: false`: a checkout without its root `node_modules`.
 */
export async function linkedBuildWorkspace(t, answer = () => ({}), { installed = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'linked-builds-'));
  const running = new Set();
  const sockets = new Set();
  /** Builds started, by package, and the most of one package that ever ran at once. */
  const builds = { base: 0, ui: 0 };
  const active = { base: 0, ui: 0 };
  const peak = { base: 0, ui: 0 };
  const server = createServer((socket) => {
    sockets.add(socket);
    let build;
    socket.on('error', () => socket.destroy()); // a build killed mid-step resets its socket; `close` below records it
    socket.on('close', () => {
      sockets.delete(socket);
      if (build) active[build.pkg]--;
    });
    createInterface({ input: socket }).on('line', async (line) => {
      const { pkg, event } = JSON.parse(line);
      if (!build) {
        build = { pkg, nth: ++builds[pkg] };
        peak[pkg] = Math.max(peak[pkg], ++active[pkg]);
      }
      const reply = (await answer({ pkg, event, nth: build.nth })) ?? {};
      if (!socket.destroyed) socket.write(`${JSON.stringify(reply)}\n`);
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));

  t.after(async () => {
    for (const child of running) child.kill('SIGKILL');
    for (const socket of sockets) socket.destroy();
    await new Promise((done) => server.close(done));
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });

  const write = (file, text) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const read = (file) => readFileSync(join(root, file), 'utf8');
  copyScripts(root);
  if (installed) mkdirSync(join(root, 'node_modules'));
  write('pnpm-workspace.yaml', "packages:\n  - 'packages/*'\n  - app\n  - base-app\n");
  write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n\nimporters:\n\n  packages/base: {}\n\n  packages/ui: {}\n\nsnapshots: {}\n");
  write('app/package.json', JSON.stringify({ name: 'app', dependencies: { ui: 'workspace:*' } }));
  write('base-app/package.json', JSON.stringify({ name: 'base-app', dependencies: { base: 'workspace:*' } }));
  for (const [name, link] of [['base', ''], ['ui', 'base']]) {
    write(`packages/${name}/build.mjs`, FAKE_BUILD);
    write(`packages/${name}/src/index.ts`, `${name}-v1`);
    write(`packages/${name}/package.json`, JSON.stringify({
      name, type: 'module', main: 'dist/index.js', types: 'dist/index.d.ts',
      scripts: { build: `node build.mjs ${name} ${link}`.trim() },
      dependencies: link ? { [link]: 'workspace:*' } : {},
    }));
  }

  /**
   * Run the real script for one consumer: `app` (links `ui`, so both packages) or `base-app` (links `base` alone).
   * `exited` settles with its status, all its output, and what of that was stderr (`errors`); `printed(re)` when the output matches.
   */
  function run(flags = [], consumer = 'app') {
    const child = spawn(process.execPath, [join(root, 'scripts', 'ensure-linked-builds.mjs'), ...flags, join(root, consumer)], {
      cwd: root,
      env: { ...process.env, BUILD_SIGNAL_PORT: String(server.address().port), npm_config_update_notifier: 'false' },
    });
    running.add(child);
    let output = '';
    let errors = '';
    const waiting = new Set();
    const hear = (chunk) => {
      output += chunk;
      for (const listener of waiting) listener();
    };
    child.stdout.on('data', hear);
    child.stderr.on('data', (chunk) => {
      errors += chunk;
      hear(chunk);
    });
    return {
      child,
      exited: new Promise((done) => child.on('close', (status) => {
        running.delete(child);
        done({ status, output, errors });
      })),
      printed: (pattern) => new Promise((done) => {
        const listener = () => {
          if (!pattern.test(output)) return;
          waiting.delete(listener);
          done(output);
        };
        waiting.add(listener);
        listener();
      }),
    };
  }

  return { root, builds, peak, run, write, read, exists: (file) => existsSync(join(root, file)) };
}
