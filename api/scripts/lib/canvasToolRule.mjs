import { walk } from '../../../packages/agent-tools/src/scan/estree.mjs';
import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';

const actions = 'frontend/src/components/creation-canvas/actions/';
const contract = 'packages/creation-canvas-contract/src';
const frontend = 'frontend/src';
const PROMPT_FILES = [
  'frontend/src/lib/creationCanvasAi.ts',
  // The assembled system prompt moved here. Scanning only the runner left rule 3
  // vacuous for every paragraph that actually reaches the model.
  'frontend/src/lib/canvasAiSystemPrompt.ts',
];

/** True when this node sits inside the true-branch of a `persistence === 'server'`
 *  conditional — i.e. the text only reaches a signed-in board. */
function isServerOnly(node, ancestors, text) {
  const chain = [...ancestors, node];
  for (let i = chain.length - 1; i > 0; i -= 1) {
    const current = chain[i];
    const parent = chain[i - 1];
    if (parent.type !== 'ConditionalExpression') continue;
    const condition = text.slice(parent.test.start, parent.test.end);
    if (parent.consequent === current && /persistence\s*===\s*'server'/.test(condition)) return true;
    // The mirror form: `persistence === 'local' ? [] : [ … ]`.
    if (parent.alternate === current && /persistence\s*===\s*'local'/.test(condition)) return true;
  }
  return false;
}


function prepare(texts) {
  const imports = new Map(), mentions = [];
  function collect(file, { specs, names }) {
    if (specs) imports.set(file, specs);
    else mentions.push(...names);
  }

  function finish() {
    const failures = [];
    const CANVAS_ACTION_FILES = [...texts.keys()].filter(path => path.startsWith(actions) &&
      /^[^/]+\.tsx?$/.test(path.slice(actions.length)) && !/\.test\.tsx?$/.test(path)).sort();
    function composedModules(entry, seen = new Set([entry])) {
      const modules = [];
      for (const specifier of imports.get(entry) ?? []) {
        const base = specifier.startsWith('@/lib/') ? 'frontend/src/' + specifier.slice(2)
          : specifier.startsWith('.') ? relativeModule(entry, specifier)
            : null;
        if (!base) continue;
        const found = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find((candidate) => texts.has(candidate));
        if (!found) {
          failures.push(entry + ' cannot resolve ' + specifier);
          continue;
        }
        if (seen.has(found)) continue;
        seen.add(found);
        modules.push(found);
        if (/^canvasBuild/.test(found.split('/').pop())) modules.push(...composedModules(found, seen));
      }
      return modules;
    }
    const CANVAS_BUILD_ENTRY = 'frontend/src/lib/canvasBuildTools.ts';

    const CANVAS_FILES = [...new Set([
      'frontend/src/components/creation-canvas/CreationCanvas.tsx',
      ...CANVAS_ACTION_FILES,
      CANVAS_BUILD_ENTRY,
      ...(texts.has(CANVAS_BUILD_ENTRY) ? composedModules(CANVAS_BUILD_ENTRY) : []),
      'frontend/src/lib/canvasFounderOpsTools.ts',
      'frontend/src/lib/canvasEquityTools.ts',
      // These three were declaring canvas tools that this guard never saw, which is the
      // instruction above going unfollowed rather than a limitation: five tools
      // (`canvas_legal_document_*`, `canvas_request_signature`) were advertised by the canvas
      // and named nowhere in the contract, so rule 1 was simply not being applied to them.
      'frontend/src/lib/canvasDataRoomTools.ts',
      'frontend/src/lib/canvasDocumentTemplateTools.ts',
      'frontend/src/lib/canvasLegalDocumentTools.ts',
      // The legal seat's RECORD projection (`canvas_sync_legal`), added with the three
      // record kinds it fills. Listed the same day it was written, because a family absent
      // from this array makes the guard pass VACUOUSLY — its tools are unclassified, which
      // means they are advertised to a guest board rather than account-gated, and nothing
      // says so. That is exactly how the five `canvas_legal_document_*`/`canvas_request_
      // signature` tools three lines up went a release without rule 1 applying to them.
      'frontend/src/lib/canvasLegalRecordTools.ts',
      'frontend/src/lib/canvasSignatureTools.ts',
      'frontend/src/lib/canvasSellMotionTools.ts',
      // The requisition's binding to its real `job_postings` row (FO-B3). Listed the same
      // day it was written, for the reason the note above `canvasLegalRecordTools.ts` gives:
      // a family absent from this array makes the guard pass VACUOUSLY.
      'frontend/src/lib/canvasHiringPostingTools.ts',
      // The prompt library's read-and-version loop. Listed the same day it was written, for
      // the same reason as the two families above.
      'frontend/src/lib/canvasPromptLibraryTools.ts',
      // The Studio's live-preview review probe (`canvas_inspect_preview`). Listed the same
      // day it was written, for the reason the note above `canvasLegalRecordTools.ts` gives.
      'frontend/src/lib/previewProbe/inspectPreviewAction.ts',
      // The build vocabulary's own parts (file actions, reads, history, the shell `canvas_run_build_command`, the preview
      // console reader) are followed from `canvasBuildTools.ts`'s imports above, not listed.
    ])];
    const CONTRACT_FILE = 'packages/creation-canvas-contract/src/canvasTools.ts';
    const missing = [...CANVAS_FILES, CONTRACT_FILE, ...PROMPT_FILES].filter(file => !texts.has(file));
    if (missing.length) return missing.map(file => ({ file, line: 1, message: 'Missing canvas tool input.' }));
    function contractToolConstants() {
      // Every module of the contract, not just `canvasTools.ts`: a tool family named in
      // its own module (`canvasVideoTools.ts`) is still one place that spells each name.
      const contractDir = 'packages/creation-canvas-contract/src';
      const constants = new Map();
      for (const entry of [...texts.keys()].filter(file => file.startsWith(contractDir + '/'))) {
        if (!entry.endsWith('.ts') || entry.endsWith('.test.ts')) continue;
        const text = texts.get(entry);
        for (const m of text.matchAll(/^export const ([A-Z][A-Z0-9_]*)\s*=\s*'(canvas_[a-z0-9_]+)';$/gm)) {
          constants.set(m[1], m[2]);
        }
      }
      return constants;
    }

    /**
     * Tool names the canvas declares, each with the DESCRIPTION it advertises.
     *
     * A declaration is `name: 'canvas_x',` (or `name: SOME_CONST,` naming a constant
     * {@link contractToolConstants} resolves) followed by its `description:` and then
     * `parameters:`, so the span between the name and the parameters is exactly the
     * description — no separate string parser needed, and a template literal is covered.
     */
    function declaredCanvasTools() {
      const constants = contractToolConstants();
      const declarations = new Map();
      for (const file of CANVAS_FILES) {
        const text = texts.get(file);
        for (const m of text.matchAll(/^\s*name:\s*(?:'(canvas_[a-z0-9_]+)'|([A-Z][A-Z0-9_]*)),$/gm)) {
          const name = m[1] ?? constants.get(m[2]);
          if (!name) continue;
          const end = text.indexOf('parameters:', m.index);
          declarations.set(name, end === -1 ? '' : text.slice(m.index + m[0].length, end));
        }
      }
      return declarations;
    }

    /** Tool names the shared contract classifies, per set. */
    function classifiedCanvasTools() {
      const text = texts.get(CONTRACT_FILE);
      const read = (constName) => {
        const block = new RegExp(`export const ${constName} = \\[([\\s\\S]*?)\\] as const;`).exec(text);
        if (!block) return null;
        return [...block[1].matchAll(/'(canvas_[a-z0-9_]+)'/g)].map((m) => m[1]);
      };
      return {
        guestSafe: read('GUEST_SAFE_CANVAS_TOOLS'),
        guestGated: read('GUEST_GATED_CANVAS_TOOLS'),
        accountRequired: read('ACCOUNT_REQUIRED_CANVAS_TOOLS'),
      };
    }

    const declarations = declaredCanvasTools();
    const declared = new Set(declarations.keys());
    const { guestSafe, guestGated, accountRequired } = classifiedCanvasTools();
    if (!declared.size || !guestSafe || !guestGated || !accountRequired) {
      return [{ file: CONTRACT_FILE, line: 1, message: 'No canvas declarations or incomplete classification.' }];
    }
    const classified = [...guestSafe, ...guestGated, ...accountRequired];
    /** Advertised to an anonymous board: guest-safe outright, or gated but present. */
    const guestAdvertised = new Set([...guestSafe, ...guestGated]);


    const duplicates = classified.filter((name, index, all) => all.indexOf(name) !== index);
    for (const name of new Set(duplicates)) {
      failures.push(`${name} is classified twice — a tool is guest-safe, guest-gated, or account-required, never more than one.`);
    }

    for (const name of declared) {
      if (!classified.includes(name)) {
        failures.push(`${name} is advertised by the canvas but classified nowhere. Add it to GUEST_SAFE_CANVAS_TOOLS (local document / public API only), GUEST_GATED_CANVAS_TOOLS (needs a tenant, but refuses a guest with the account gate in the browser), or ACCOUNT_REQUIRED_CANVAS_TOOLS (reads or writes a tenant resource) in packages/creation-canvas-contract/src/canvasTools.ts.`);
      }
    }

    for (const name of classified) {
      if (!declared.has(name)) {
        failures.push(`${name} is classified in the contract but no longer declared by the canvas. Remove it.`);
      }
    }

    // RULE 2 — a description may not redirect the model to a tool this session lacks.
    for (const [name, description] of declarations) {
      if (!guestAdvertised.has(name)) continue;
      const referenced = new Set([...description.matchAll(/canvas_[a-z0-9_]+/g)].map((m) => m[0]));
      for (const other of referenced) {
        if (other === name || !declared.has(other) || guestAdvertised.has(other)) continue;
        failures.push(`${name} is advertised to anonymous boards but its description names ${other}, which is account-required and absent there. Either reclassify ${other} as guest-gated so it can state its own reason, or stop naming it in a guest-visible description.`);
      }
    }
    const results = failures.map(message => ({ file: CONTRACT_FILE, line: 1, message }));
    for (const { file, line, name } of mentions) {
      if (declared.has(name) && !guestAdvertised.has(name)) results.push({ file, line, message: 'Guest prompt names account-only tool ' + name });
    }
    return results;
  }
  return { candidate: file => PROMPT_FILES.includes(file) || /\/canvasBuild[^/]*\.tsx?$/.test(file), collect, finish };
}

function measure(file, parsed) {
  const namesFound = [];
  if (PROMPT_FILES.includes(file)) {
    walk(parsed.program, (node, ancestors) => {
      if (!(node.type === 'Literal' && typeof node.value === 'string') && node.type !== 'TemplateLiteral') return;
      if (isServerOnly(node, ancestors, parsed.text)) return;
      const names = parsed.text.slice(node.start, node.end).match(/canvas_[a-z0-9_]+/g) ?? [];
      for (const name of new Set(names)) namesFound.push({ file, line: parsed.lineOf(node.start), name });
    });
  } else {
    const specs = [];
    for (const node of parsed.program.body) {
      if (node.type === 'ImportDeclaration' ? node.importKind === 'type' :
          !['ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) || node.exportKind === 'type') continue;
      if (node.source) specs.push(node.source.value);
    }
    return { specs };
  }
  return { names: namesFound };
}

export const canvasToolRule = {
  measure,
  id: 'check:canvas-tools', scope: 'repo', whole: true, targets: [frontend, contract],
  accepts: path => (path.startsWith(frontend + '/') || path.startsWith(contract + '/')) && /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path),
  support: file => PROMPT_FILES.includes(file),
  ready: texts => texts.has(contract + '/canvasTools.ts'), prepare,
};
