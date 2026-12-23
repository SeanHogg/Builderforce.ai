// Run inside the isolated network as the test user. Bind every listener
// before starting Electron and fail the launch if the evidence cannot be saved.
import { createServer } from 'node:net';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const [log, hosts, executable, ...args] = process.argv.slice(2);
writeFileSync(log, '');
for (const line of readFileSync(hosts, 'utf8').trim().split('\n').slice(1)) {
  const [address, host] = line.split(' ');
  for (const port of [80, 443]) {
    const server = createServer(socket => {
      appendFileSync(log, JSON.stringify({ target: `${host}:${port}`, at: new Date().toISOString() }) + '\n');
      socket.destroy();
    });
    server.listen(port, address);
    await once(server, 'listening');
  }
}

const child = spawn(executable, args, { stdio: 'inherit' });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
const [code] = await once(child, 'exit');
process.exit(code ?? 1);
