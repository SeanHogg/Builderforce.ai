import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * regression: the api bundle carries no document library (REL-G015, docs/specs/documents-service.md).
 *
 * unpdf (pdf.js), pdf-lib, pptxgenjs and jszip live in the documents Worker; the api reaches them through
 * `DocumentsPort`. Two things put them back: an import of the library itself, and an import of the code that wraps it
 * (the writers and the watermark moved to `packages/documents`, extraction is `@builderforce/agent-tools/documents`).
 * This reads every import specifier under `api/src` as text and fails on either.
 */

const API_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const API_ROOT = path.resolve(API_SRC, '..');

/** A package, or any subpath of it. */
const LIBRARIES = ['unpdf', 'pdf-lib', 'pptxgenjs', 'jszip'];
const FORBIDDEN_PACKAGE = new RegExp(`^(?:${LIBRARIES.join('|')})(?:/|$)`);
/** The wrappers: the documents package, the extractor entry, and the old homes of the writers and the watermark. */
const FORBIDDEN_MODULE = /^@builderforce\/(?:documents(?:\/|$)|agent-tools\/documents$)|(?:^|\/)application\/office(?:\/|$)|(?:^|\/)office\/(?:docxWriter|docxSourceWriter|pdfWriter|pdfFonts|xlsxWriter|slidesRenderer|pptxPresentation|markdownBlocks)$|(?:^|\/)documentWatermark$/;

const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full);
    return /\.(?:ts|tsx|mts|cts)$/.test(entry.name) ? [full] : [];
  });
}

/** Every module specifier a file imports, statically or dynamically. */
function specifiersOf(file: string): string[] {
  return [...readFileSync(file, 'utf8').matchAll(SPECIFIER)].map((match) => match[2]!);
}

/**
 * REACH, not just imports. esbuild-wasm overflows its stack on pdf.js even when it later tree-shakes it, so the api must never
 * REACH a module that imports unpdf — through the `@builderforce/agent-tools` root barrel included (which once re-exported the
 * extractor). Importing the bare root is fine ONLY because nothing under it reaches unpdf; this walks the import graph to prove it.
 */
const REPO = path.resolve(API_ROOT, '..');
const AGENT_TOOLS = path.join(REPO, 'packages', 'agent-tools');
const AGENT_TOOLS_EXPORTS = (JSON.parse(readFileSync(path.join(AGENT_TOOLS, 'package.json'), 'utf8')) as { exports: Record<string, string> }).exports;

function resolveFile(base: string): string | undefined {
  const stripped = base.replace(/\.(?:js|ts)$/, '');
  return [`${stripped}.ts`, path.join(stripped, 'index.ts'), base].find((candidate) =>
    statSync(candidate, { throwIfNoEntry: false })?.isFile());
}

/** The file a specifier names, when it is relative or an `@builderforce/agent-tools` entry; anything else is not walked. */
function resolveWalked(specifier: string, from: string): string | undefined {
  if (specifier.startsWith('.')) return resolveFile(path.resolve(path.dirname(from), specifier));
  if (specifier === '@builderforce/agent-tools') return resolveFile(path.join(AGENT_TOOLS, AGENT_TOOLS_EXPORTS['.']!));
  if (!specifier.startsWith('@builderforce/agent-tools/')) return undefined;
  const subpath = specifier.slice('@builderforce/agent-tools'.length).replace(/\.js$/, '');
  const exported = AGENT_TOOLS_EXPORTS[`.${subpath}`];
  return resolveFile(exported ? path.join(AGENT_TOOLS, exported) : path.join(AGENT_TOOLS, 'src', subpath));
}

// Build one filesystem snapshot for the suite. The direct-import check includes tests;
// the transitive check starts at production callers and follows their resolved imports.
const self = fileURLToPath(import.meta.url);
const apiFiles = sourceFiles(API_SRC).filter((file) => file !== self);
const productionCallers: string[] = [];
const imports = new Map<string, string[]>();
const edges = new Map<string, string[]>();
const rootEntry = path.join(AGENT_TOOLS, AGENT_TOOLS_EXPORTS['.']!);
const documentEntry = path.join(AGENT_TOOLS, AGENT_TOOLS_EXPORTS['./documents']!);

beforeAll(() => {
  for (const file of apiFiles) {
    const specifiers = specifiersOf(file);
    imports.set(file, specifiers);
    if (!/\.test(?:-util)?\.tsx?$/.test(file) && specifiers.some((s) => s.startsWith('@builderforce/agent-tools'))) {
      productionCallers.push(file);
    }
  }

  const queue = [...productionCallers, rootEntry, documentEntry];
  while (queue.length) {
    const file = queue.pop()!;
    if (edges.has(file)) continue;
    const specifiers = imports.get(file) ?? specifiersOf(file);
    imports.set(file, specifiers);
    const next = specifiers.map((s) => resolveWalked(s, file)).filter((p): p is string => p !== undefined);
    edges.set(file, next);
    queue.push(...next);
  }
}, 120_000);

function reachingLibraries(entries: string[]): string[] {
  const seen = new Set<string>();
  const offenders: string[] = [];
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (imports.get(file)!.some((s) => FORBIDDEN_PACKAGE.test(s))) {
      offenders.push(path.relative(REPO, file).split(path.sep).join('/'));
    }
    queue.push(...edges.get(file)!);
  }
  return offenders;
}

describe('regression: the api never reaches the document libraries through agent-tools', () => {
  it('no non-test api module transitively imports unpdf, pdf-lib, pptxgenjs or jszip (the bare agent-tools barrel included)', () => {
    expect(reachingLibraries(productionCallers)).toEqual([]);
  });

  it('the bare @builderforce/agent-tools root reaches no document library', () => {
    expect(reachingLibraries([rootEntry])).toEqual([]);
  });

  it('the walker finds unpdf behind @builderforce/agent-tools/documents (positive control: it can see the leak)', () => {
    expect(reachingLibraries([documentEntry])).toContain('packages/agent-tools/src/knowledge/documents/documentText.ts');
  });
});

describe('regression: the api imports no document library', () => {
  it('imports none of unpdf, pdf-lib, pptxgenjs or jszip, nor the modules that wrap them', () => {
    const offenders = apiFiles.flatMap((file) => imports.get(file)!
      .filter((specifier) => FORBIDDEN_PACKAGE.test(specifier) || FORBIDDEN_MODULE.test(specifier))
      .map((specifier) => `${path.relative(API_SRC, file).split(path.sep).join('/')} imports '${specifier}'`));
    expect(offenders).toEqual([]);
  });

  it('declares none of them as a dependency', () => {
    const manifest = JSON.parse(readFileSync(path.join(API_ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>; devDependencies?: Record<string, string>;
    };
    const declared = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
    expect(declared.filter((name) => LIBRARIES.includes(name))).toEqual([]);
  });

  it('scans the specifiers it claims to (the detector itself catches each forbidden shape)', () => {
    const hits = (specifier: string): boolean => FORBIDDEN_PACKAGE.test(specifier) || FORBIDDEN_MODULE.test(specifier);
    for (const specifier of [
      'unpdf', 'pdf-lib', 'pptxgenjs', 'pptxgenjs/dist/x', 'jszip', '@builderforce/agent-tools/documents', '@builderforce/documents',
      '../office/pdfWriter', '../../application/office/docxWriter', '../security/documentWatermark',
    ]) expect(hits(specifier), specifier).toBe(true);
    for (const specifier of ['fflate', '@builderforce/agent-tools', '@builderforce/document-contract', '../documents/DocumentsPort', 'pdf-parse']) {
      expect(hits(specifier), specifier).toBe(false);
    }
    const sample = `import x from 'pdf-lib';\nconst y = await import("unpdf");\nexport { z } from '../office/xlsxWriter';`;
    expect([...sample.matchAll(SPECIFIER)].map((match) => match[2])).toEqual(['pdf-lib', 'unpdf', '../office/xlsxWriter']);
  });
});
