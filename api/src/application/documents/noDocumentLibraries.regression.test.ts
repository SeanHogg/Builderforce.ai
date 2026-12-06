import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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
  return [`${stripped}.ts`, path.join(stripped, 'index.ts'), base].find((candidate) => {
    try { return readFileSync(candidate, 'utf8') !== undefined; } catch { return false; }
  });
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

/** Every file reachable from `entries`, mapped to the file that first reached it. */
function reach(entries: string[]): Map<string, string> {
  const seen = new Map<string, string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop()!;
    for (const specifier of specifiersOf(file)) {
      const next = resolveWalked(specifier, file);
      if (next && !seen.has(next)) { seen.set(next, file); queue.push(next); }
    }
  }
  return seen;
}

/** Files in the walk whose own imports name a document library: the modules the api must not reach. */
const reachingLibraries = (entries: string[]): string[] => [
  ...entries,
  ...reach(entries).keys(),
].filter((file) => specifiersOf(file).some((specifier) => FORBIDDEN_PACKAGE.test(specifier)))
  .map((file) => path.relative(REPO, file).split(path.sep).join('/'));

describe('regression: the api never reaches the document libraries through agent-tools', () => {
  const self = fileURLToPath(import.meta.url);
  const apiFiles = sourceFiles(API_SRC).filter((file) => file !== self && !/\.test(?:-util)?\.tsx?$/.test(file));

  it('no non-test api module transitively imports unpdf, pdf-lib, pptxgenjs or jszip (the bare agent-tools barrel included)', () => {
    expect(reachingLibraries(apiFiles.filter((file) => specifiersOf(file).some((s) => s.startsWith('@builderforce/agent-tools'))))).toEqual([]);
  });

  it('the bare @builderforce/agent-tools root reaches no document library', () => {
    expect(reachingLibraries([path.join(AGENT_TOOLS, AGENT_TOOLS_EXPORTS['.']!)])).toEqual([]);
  });

  it('the walker finds unpdf behind @builderforce/agent-tools/documents (positive control: it can see the leak)', () => {
    const entry = path.join(AGENT_TOOLS, AGENT_TOOLS_EXPORTS['./documents']!);
    expect(reachingLibraries([entry])).toContain('packages/agent-tools/src/knowledge/documents/documentText.ts');
  });
});

describe('regression: the api imports no document library', () => {
  const self = fileURLToPath(import.meta.url);
  const offenders = sourceFiles(API_SRC)
    .filter((file) => file !== self)
    .flatMap((file) => specifiersOf(file)
      .filter((specifier) => FORBIDDEN_PACKAGE.test(specifier) || FORBIDDEN_MODULE.test(specifier))
      .map((specifier) => `${path.relative(API_SRC, file).split(path.sep).join('/')} imports '${specifier}'`));

  it('imports none of unpdf, pdf-lib, pptxgenjs or jszip, nor the modules that wrap them', () => {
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
