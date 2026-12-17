/**
 * A local https preview relay for the WebContainers perf spec (BF_PERF_LOCAL_RELAY=1).
 *
 * The deployed relay (https://preview.builderforce.ai) answers `frame-ancestors
 * https://builderforce.ai https://studio.builderforce.ai`, so a harness page on the loopback
 * origin can never frame it (`ERR_BLOCKED_BY_RESPONSE`, and the runtime reports "The preview
 * relay ... did not start."). This serves the SAME files from the installed
 * `@seanhogg/builderforce-webcontainers` package (the version the harness bundles, so relay
 * and runtime cannot drift) with the package's own header sets and its own `sw.js` gate,
 * but with `frame-ancestors` limited to the harness origin.
 *
 * https is required by the runtime, so the leaf comes from the package's name-constrained
 * loopback CA, kept in a throwaway temp dir (never the user's launcher CA store). Chromium
 * is launched with --ignore-certificate-errors in this mode (see playwright.perf.config.ts).
 */
import { createServer as createHttpsServer, type Server } from 'node:https';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AddressInfo } from 'node:net';

const FRONTEND_PACKAGE = '../../../../frontend/node_modules/@seanhogg/builderforce-webcontainers';
const WORKER_SCRIPTS = ['process-worker.js', 'python-worker.js', 'php-worker.js', 'dotnet-worker.js', 'rust-worker.js'] as const;
const RELAY_PATH = '/__bfwc/';

export interface LocalRelay {
  /** The relay page URL to hand to `startPreviewRuntime`. */
  relayUrl: string;
  close(): Promise<void>;
}

/** The package `dist/` to serve: BF_PERF_RELAY_DIST, else the frontend's installed package. */
export function relayDistDir(here: string, env: NodeJS.ProcessEnv = process.env): string {
  return env.BF_PERF_RELAY_DIST ? resolve(env.BF_PERF_RELAY_DIST) : resolve(here, FRONTEND_PACKAGE, 'dist');
}

const load = async (dist: string, file: string): Promise<any> => import(pathToFileURL(join(dist, file)).href);

/** Serve `dist`'s relay files over https on a free loopback port, framable only by `hostOrigin`. */
export async function startLocalRelay(dist: string, hostOrigin: string): Promise<LocalRelay> {
  if (!existsSync(join(dist, 'relay.html'))) throw new Error(`No relay.html in ${dist} (set BF_PERF_RELAY_DIST to a built @seanhogg/builderforce-webcontainers dist).`);
  const tls = await load(dist, 'launcher/server/tls/localCa.js');
  const certs = await load(dist, 'launcher/server/tls/issueCert.js');
  const headers = await load(dist, 'launcher/server/previewHeaders.js');

  const caDir = mkdtempSync(join(tmpdir(), 'bf-perf-relay-ca-'));
  const leaf = certs.issueLeaf(await tls.loadOrCreateLocalCa(caDir), '127.0.0.1');
  const frameAncestors = [hostOrigin];
  const relayHtml = readFileSync(join(dist, 'relay.html'));
  const readScript = (name: string): Buffer | undefined => (existsSync(join(dist, name)) ? readFileSync(join(dist, name)) : undefined);

  const server: Server = createHttpsServer({ key: leaf.keyPem, cert: leaf.certPem }, (request, response) => {
    const url = new URL(request.url ?? '/', 'https://127.0.0.1');
    const name = url.pathname.startsWith(RELAY_PATH) ? url.pathname.slice(RELAY_PATH.length) : '';
    const send = (status: number, head: Record<string, string>, body: string | Buffer = '') => {
      response.writeHead(status, head);
      response.end(body);
    };
    if (name === 'relay.html') return send(200, headers.relayHeaders(frameAncestors), relayHtml);
    if (name === 'sw.js') {
      const script = readScript('sw.js');
      // The gate vouches only for the framers this relay itself allows (the harness origin); no extra egress.
      if (!script || !headers.serviceWorkerAllowed(url, [], frameAncestors)) return send(403, { 'Content-Type': 'text/plain' }, 'This preview configuration is not granted.');
      return send(200, headers.serviceWorkerHeaders(), script);
    }
    if ((WORKER_SCRIPTS as readonly string[]).includes(name)) {
      const script = readScript(name);
      if (script) return send(200, headers.workerScriptHeaders(), script);
    }
    send(404, headers.previewDocumentHeaders(url.host, frameAncestors), 'Not found.');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    relayUrl: `https://127.0.0.1:${port}${RELAY_PATH}relay.html`,
    close: () => new Promise<void>((done) => {
      server.close(() => {
        rmSync(caDir, { recursive: true, force: true });
        done();
      });
      server.closeAllConnections?.();
    }),
  };
}
