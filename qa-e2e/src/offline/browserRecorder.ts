import type { BrowserContext } from '@playwright/test';

const PLATFORM_DOMAINS = ['builderforce.ai', 'app.builderforce.ai', 'api.builderforce.ai', 'www.builderforce.ai'];

export function isPlatformHost(hostname: string): boolean {
  return hostname === 'builderforce.ai' || hostname.endsWith('.builderforce.ai');
}

/** Map platform browser traffic, including MV3 worker traffic, to the TCP recorder. */
export function browserRecorderArgs(port: number): string[] {
  const mappings = PLATFORM_DOMAINS.map((host) => `MAP ${host} 127.0.0.1:${port}`);
  return [
    `--host-resolver-rules=${mappings.join(',')},MAP *.builderforce.ai 127.0.0.1:${port},MAP * ~NOTFOUND,EXCLUDE localhost,EXCLUDE 127.0.0.1`,
    '--no-proxy-server',
    '--disable-quic',
    '--disable-background-networking',
  ];
}

/** Every platform request the context saw, as "METHOD host/path" — evidence for a denial failure. */
export function logBrowserPlatformRequests(context: BrowserContext): () => string[] {
  const seen: string[] = [];
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (isPlatformHost(url.hostname)) seen.push(`${request.method()} ${url.host}${url.pathname}`);
  });
  return () => [...seen];
}

/** Chromium's request events report attempted traffic before a socket is opened. */
export function accountBrowserRequests(context: BrowserContext): () => number {
  let attempted = 0;
  context.on('request', (request) => {
    if (isPlatformHost(new URL(request.url()).hostname)) attempted++;
  });
  return () => attempted;
}
