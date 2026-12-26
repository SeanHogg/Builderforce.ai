/**
 * Runs `npm run build` in the current directory for `linkedBuildRun.mjs`, as a process that exists exactly as long as the
 * build does, even when the script that started it is killed. It prints its process id, waits for a line that says the id
 * is recorded, and only then builds.
 *
 * WHY a process of its own: on Windows, Node ends its direct child when it is killed itself, but not that child's
 * children. So the shell the script starts dies with it while npm and the build carry on, and the shell's process id says
 * nothing about them. This process is started BY that shell, as npm would be, so it carries on too. (`detached` would
 * also keep the shell alive, but gives the build no console, and Windows then opens a window for each program it runs.)
 */
import { spawn } from 'node:child_process';

const abandoned = () => process.exit(1); // the script went away before it recorded this process: nothing may be built

/** Pass a build's output on, and go on reading it when nobody listens any more: a build must not die of a closed pipe. */
function forward(from, to) {
  let heard = true;
  to.on('error', () => { heard = false; }); // the script was killed; there is nobody left to report to
  from.on('data', (chunk) => { if (heard) to.write(chunk); });
}

process.stdin.once('end', abandoned);
process.stdin.once('data', () => {
  process.stdin.off('end', abandoned);
  process.stdin.destroy();
  const build = spawn('npm run build', { shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  forward(build.stdout, process.stdout);
  forward(build.stderr, process.stderr);
  build.on('error', (error) => {
    console.error(`could not start npm: ${error.message}`);
    process.exit(1);
  });
  // Not `process.exit`: on Windows it would cut off output still on its way to the script.
  build.on('close', (status) => { process.exitCode = status ?? 1; });
});
console.log(process.pid);
