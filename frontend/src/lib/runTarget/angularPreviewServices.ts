import type { ServiceSpec } from '@seanhogg/builderforce-webcontainers/app';

/**
 * The Angular starter's Vite command hands the source tree to the browser's
 * Angular compiler. Installing the CLI and its build tools first can exhaust
 * the one-shot service deadline before that handoff ever starts. Adapt only
 * the browser plan, including for boards saved with the original manifest.
 */
export function angularPreviewServices(services: ServiceSpec[], files: Record<string, string>): ServiceSpec[] {
  const source = files['web/package.json'];
  if (!source || !files['web/angular.json'] || !files['web/src/main.ts']) return services;
  const install = services.find(s => s.id === 'install-web');
  const web = services.find(s => s.id === 'web');
  if (!install || !web || install.root !== '/web' || web.root !== install.root ||
      install.runtime !== 'node' || web.runtime !== 'node' || web.role !== 'frontend' ||
      install.command !== 'npm' || install.args?.length !== 1 || install.args[0] !== 'install' ||
      install.readiness?.kind !== 'exit-zero' || install.dependsOn?.length ||
      web.command !== 'npm' || web.args?.join(' ') !== 'run dev' || !web.dependsOn?.includes(install.id)) return services;
  if (services.some(s => s !== web && s !== install && (s.root === web.root || s.dependsOn?.includes(install.id)))) return services;

  // A custom install or development lifecycle may generate required files.
  try {
    const pkg = JSON.parse(source);
    if (pkg?.dependencies?.['@angular/core'] !== '^19.2.0' ||
        pkg.scripts?.dev !== 'vite --port 5173' || web.port !== 5173 ||
        Object.keys(pkg.scripts).some(key => !['ng', 'start', 'dev', 'build'].includes(key))) return services;
  } catch {
    // Leave malformed packages to npm for its normal diagnostics.
    return services;
  }
  const dependsOn = web.dependsOn.filter(id => id !== install.id);
  return services.filter(s => s !== install).map(s => s === web ? { ...web, dependsOn } : s);
}
