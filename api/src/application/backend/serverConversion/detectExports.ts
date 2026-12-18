/**
 * The exports one file declares in its body, as `detectFile.ts` walks it — CommonJS
 * (`module.exports = { todos }`, `module.exports = router`, `exports.todos = todos`) and
 * a local `export { todos as default }`. Split from `detectFile.ts` so that file stays
 * one readable pass.
 *
 * An export that is a function defined in place (`exports.requireAuth = (req, res, next)
 * => …`) is recorded as such (round 7, M3): mounted with `use`, it is middleware, never a
 * router whose routes went unseen.
 */

import { identifierName, isNode, memberPath, stringValue, unwrap, type AstNode } from './ast';
import { isFunctionNode } from './detectHelpers';

export interface ExportSink {
  /** Exported name → the local it names (`detectFile` turns locals into binding keys). */
  exports: Map<string, string>;
  /** Exported names that are functions: middleware, never a router (M3). */
  functionExports: Set<string>;
}

/** Record what `node` exports, when it is a CommonJS assignment or a local `export { … }`. */
export function noteExport(node: AstNode, sink: ExportSink): void {
  if (node.type === 'AssignmentExpression') {
    const target = memberPath(node.left)?.join('.') ?? '';
    const right = unwrap(node.right);
    if (target === 'module.exports' && right?.type === 'ObjectExpression') {
      for (const p of (right.properties as AstNode[]) ?? []) {
        const key = identifierName(p.key) ?? stringValue(p.key);
        if (!key) continue;
        const value = identifierName(p.value);
        if (value) sink.exports.set(key, value);
        else if (p.method === true || isFunctionNode(unwrap(p.value))) sink.functionExports.add(key);
      }
    } else if (target === 'module.exports' || /^(module\.)?exports\.[^.]+$/.test(target)) {
      const name = target === 'module.exports' ? 'default' : target.split('.').at(-1)!;
      const value = identifierName(right);
      if (value) sink.exports.set(name, value);
      else if (isFunctionNode(right)) sink.functionExports.add(name);
    }
    return;
  }
  if (node.type === 'ExportNamedDeclaration' && !isNode(node.source) && Array.isArray(node.specifiers)) {
    for (const s of node.specifiers as AstNode[]) {
      const local = identifierName(s.local);
      const exported = identifierName(s.exported) ?? stringValue(s.exported);
      if (local && exported) sink.exports.set(exported, local);
    }
  }
}
