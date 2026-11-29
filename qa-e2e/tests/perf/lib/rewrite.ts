/**
 * Bare-specifier rewriting for the harness's module server.
 *
 * A browser cannot resolve `import 'react'`, and import maps do not reach module Workers
 * (which `bfi` runs in). So the server rewrites every bare specifier in the JavaScript it
 * serves to the URL the resolver gives it. Pure: the resolver is injected.
 *
 * String-literal specifiers only (static `from`, side-effect `import`, `import()`),
 * which is all the built dist files and the harness pages use.
 */

const STATIC_FROM = /(\b(?:import|export)\b[^'"`;]*?\bfrom\s*)(["'])([^"'\n]+)\2/g;
const SIDE_EFFECT = /(\bimport\s*)(["'])([^"'\n]+)\2/g;
const DYNAMIC = /(\bimport\s*\(\s*)(["'])([^"'\n]+)\2/g;

/** A specifier the browser resolves itself: relative, root-relative, absolute URL, data/blob. */
export const isBare = (specifier: string): boolean =>
  !/^(\.{1,2}\/|\/|[a-zA-Z][a-zA-Z0-9+.-]*:)/.test(specifier);

export type SpecifierResolver = (specifier: string) => string | undefined;

export function rewriteSpecifiers(source: string, resolve: SpecifierResolver): string {
  const swap = (match: string, head: string, quote: string, specifier: string): string => {
    if (!isBare(specifier)) return match;
    const url = resolve(specifier);
    return url === undefined ? match : `${head}${quote}${url}${quote}`;
  };
  return source.replace(STATIC_FROM, swap).replace(SIDE_EFFECT, swap).replace(DYNAMIC, swap);
}
