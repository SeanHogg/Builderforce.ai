import { randomUUID } from 'node:crypto';
import { createServer, request as forward, type IncomingMessage, type ServerResponse } from 'node:http';
import { HTTP_SYNC_PULL_PATH, HTTP_SYNC_PUSH_PATH } from '../../../packages/local-first/src/httpSyncTransport.js';

const HOST = '127.0.0.1';
const TENANT_ID = 7;

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
}

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  let value = '';
  request.setEncoding('utf8');
  for await (const part of request) {
    value += part;
    if (value.length > 16_384) throw new Error('device authentication body too large');
  }
  return JSON.parse(value) as Record<string, unknown>;
}

/** The device-login fixture serves only test credentials. Sync is handled by the shared server. */
export async function startVsixOfflineGateway(syncBaseUrl: string) {
  const accessKey = `bfk_offline_acceptance_${randomUUID()}`;
  const tenantToken = `offline-acceptance-${randomUUID()}`;
  const deviceCode = randomUUID();
  let baseUrl: string;
  let codeIssued = false;
  let deviceApproved = false;
  let tenantMinted = false;
  const exchanges: string[] = [];

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (request.method === 'GET' && request.url === '/activate') {
      response.writeHead(204).end();
      return;
    }
    if (request.method === 'POST') {
      switch (request.url) {
        case '/api/auth/device/code':
          if ((await body(request)).client !== 'vscode') return json(response, 400, { error: 'invalid_client' });
          codeIssued = true;
          return json(response, 200, { device_code: deviceCode, user_code: 'BF-G27', verification_uri: `${baseUrl}/activate`, interval: 1, expires_in: 30 });
        case '/api/auth/device/token':
          if (!codeIssued || (await body(request)).device_code !== deviceCode) return json(response, 403, { error: 'invalid_device' });
          deviceApproved = true;
          return json(response, 200, { access_key: accessKey, tenant_id: TENANT_ID });
        case '/api/auth/tenant-api-key-token':
          if (!deviceApproved || (await body(request)).apiKey !== accessKey) return json(response, 401, { error: 'invalid_key' });
          tenantMinted = true;
          return json(response, 200, { token: tenantToken, tenantId: TENANT_ID, userId: 'offline-acceptance', expiresIn: 3600 });
        case HTTP_SYNC_PUSH_PATH:
        case HTTP_SYNC_PULL_PATH: {
          if (!tenantMinted || request.headers.authorization !== `Bearer ${tenantToken}`) {
            request.resume();
            return json(response, 401, { error: 'tenant_token_required' });
          }
          const upstream = forward(new URL(request.url, syncBaseUrl), { method: 'POST', headers: { 'content-type': 'application/json' } }, (result) => {
            response.writeHead(result.statusCode ?? 502, result.headers);
            result.pipe(response);
          });
          upstream.on('error', () => json(response, 502, { error: 'sync_fixture_unavailable' }));
          request.pipe(upstream);
          return;
        }
      }
    }
    request.resume();
    json(response, 404, { error: 'unknown_acceptance_route' });
  };
  const server = createServer((request, response) => {
    response.once('finish', () => {
      const pathname = new URL(request.url ?? '/', baseUrl).pathname;
      exchanges.push(`${request.method} ${pathname} ${response.statusCode}`);
    });
    void handle(request, response).catch(() => json(response, 400, { error: 'invalid_acceptance_request' }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, HOST, () => {
      server.removeListener('error', reject);
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('VSIX acceptance gateway did not bind TCP'));
      baseUrl = `http://${HOST}:${address.port}`;
      resolve();
    });
  });
  return {
    baseUrl: baseUrl!,
    authenticated: () => codeIssued && deviceApproved && tenantMinted,
    exchanges: () => [...exchanges],
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}
