const routes = 'frontend/src/lib/rootRoutes.ts';
const destinations = 'frontend/src/lib/publicDestinations.ts';
const app = 'frontend/src/app/';
export const rootRoutesRule = {
  id: 'check:root-routes', scope: 'repo', targets: ['frontend/src'], whole: true,
  accepts: path => (path.startsWith(app) && /\.(?:tsx?|css|jsx?|mdx?)$/.test(path)) || path === routes || path === destinations,
  ready: texts => texts.has(routes) && texts.has(destinations),
  run(texts) {
    const failures = [];
    const fail = message => failures.push({ file: routes, line: 1, message });
    const dirs = [...texts.keys()].filter(path => path.startsWith(app) && path.slice(app.length).includes('/'))
      .map(path => path.slice(app.length).split('/')[0]).filter(name => !name.startsWith('['));
    const appDirs = [...new Set(dirs)].sort();
    const rootRoutesSource = texts.get(routes);
    const appSegmentsBlock = rootRoutesSource.match(/export const APP_ROUTE_SEGMENTS[\s\S]*?\];/)?.[0];
    if (!appSegmentsBlock) fail('[rootRoutes] APP_ROUTE_SEGMENTS could not be located in rootRoutes.ts.');
    const declaredAppSegments = [...(appSegmentsBlock ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();

    for (const dir of appDirs) {
      if (!declaredAppSegments.includes(dir)) {
        fail(
          `[rootRoutes] \`src/app/${dir}/\` exists but is not declared in APP_ROUTE_SEGMENTS.\n` +
          '    Middleware treats an undeclared root segment as a typo and hard-404s it —' +
          `\n    add '${dir}' to APP_ROUTE_SEGMENTS in src/lib/rootRoutes.ts.`,
        );
      }
    }
    for (const seg of declaredAppSegments) {
      if (!appDirs.includes(seg)) {
        fail(
          `[rootRoutes] APP_ROUTE_SEGMENTS declares '${seg}', but src/app/${seg}/ does not exist.\n` +
          '    Remove the stale entry from src/lib/rootRoutes.ts.',
        );
      }
    }

    // ── Every single-segment public destination must resolve ───────────────────
    // `[burnrateDomain]/page.tsx` serves the `PUBLIC_DESTINATIONS` rows (kind !==
    // 'link') that have no `src/app` directory of their own — those must be
    // declared in BURNRATE_DOMAIN_SEGMENTS or the same middleware check 404s them.
    const publicDestSource = texts.get(destinations);
    const destBlock = publicDestSource.match(/export const PUBLIC_DESTINATIONS[\s\S]*?\n\];/)?.[0] ?? '';
    const entryBlocks = destBlock.match(/\{[^{}]*\}/g) ?? [];
    const referenceSlugs = new Set();
    for (const entry of entryBlocks) {
      const kind = entry.match(/kind:\s*'([^']+)'/)?.[1];
      const href = entry.match(/marketingHref:\s*'([^']+)'/)?.[1];
      if (kind === 'link' || !href) continue;
      if (!href.startsWith('/') || href.slice(1).includes('/')) continue; // multi-segment — Next's own router 404s these
      const slug = href.slice(1);
      if (!appDirs.includes(slug)) referenceSlugs.add(slug);
    }

    const burnrateBlock = rootRoutesSource.match(/export const BURNRATE_DOMAIN_SEGMENTS[\s\S]*?\];/)?.[0];
    if (!burnrateBlock) fail('[rootRoutes] BURNRATE_DOMAIN_SEGMENTS could not be located in rootRoutes.ts.');
    const declaredBurnrateSegments = new Set([...(burnrateBlock ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]));

    for (const slug of referenceSlugs) {
      if (!declaredBurnrateSegments.has(slug)) {
        fail(
          `[rootRoutes] publicDestinations.ts serves '/${slug}' via [burnrateDomain] but BURNRATE_DOMAIN_SEGMENTS\n` +
          `    does not declare '${slug}' — add it in src/lib/rootRoutes.ts.`,
        );
      }
    }
    for (const slug of declaredBurnrateSegments) {
      if (!referenceSlugs.has(slug)) {
        fail(
          `[rootRoutes] BURNRATE_DOMAIN_SEGMENTS declares '${slug}', which no PUBLIC_DESTINATIONS row (kind !== 'link') serves.\n` +
          '    Remove the stale entry from src/lib/rootRoutes.ts.',
        );
      }
    }
    return failures;
  },
};
