/** Network requests the active preview host cannot grant. Report the manifest path before boot. */
export function previewNetworkIssue(manifest: object, environment: string, grantedOrigins: readonly string[]) {
  const allowed = new Set(grantedOrigins.map((origin) => origin.toLowerCase()));
  function refused(path: string) {
    return { code: 'invalid-value', severity: 'error', path, detail: 'No preview network grant.' } as const;
  }

  function check(settings: object, prefix: string): string | undefined {
    if ('egress' in settings) {
      const origins = settings.egress;
      if (!Array.isArray(origins)) return prefix + 'egress';
      const denied = origins.findIndex((origin) => typeof origin !== 'string' || !allowed.has(origin.toLowerCase()));
      if (denied >= 0) return prefix + 'egress.' + denied;
    }
    const ingress = 'ingress' in settings ? settings.ingress : undefined;
    if (ingress && typeof ingress === 'object' && 'proxies' in ingress) {
      // The application graph routes virtual services. Neither preview host grants host-side proxies.
      if (!Array.isArray(ingress.proxies) || ingress.proxies.length) return prefix + 'ingress.proxies';
    }
  }

  const rootIssue = check(manifest, '');
  if (rootIssue) return refused(rootIssue);
  if (!('environments' in manifest) || !manifest.environments || typeof manifest.environments !== 'object') return;
  const env = Object.entries(manifest.environments).find(([name]) => name === environment)?.[1];
  if (env?.overrides && typeof env.overrides === 'object') {
    const path = check(env.overrides, 'environments.' + environment + '.overrides.');
    if (path) return refused(path);
  }
}
