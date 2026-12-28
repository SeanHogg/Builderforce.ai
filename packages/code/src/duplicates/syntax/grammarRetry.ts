/**
 * Retry only a rejected Kotlin or Swift tree. The bundled grammars read "open"
 * as a modifier, and can misassociate Swift casts and optional bindings.
 * Keep line breaks and both conditional branches. Never execute this text.
 */
export function grammarRetry(language: string, text: string): string {
  if (language === 'kotlin') return text.replace(/(?<![\w`])open(?=\s*(?:[=(]|,|\}))/g, '`open`');
  if (language !== 'swift') return text;

  const cast = /(\b\w+(?:\??\[[^\]\n]+\]|\??(?:\n[ \t]+)?\.\w+|\([^()\n]*\))*) +as\? +(\[[\w: ?.,]+\]|[\w.]+) *\?\?/g;
  const binding = /(if let \w+ = )(try\?? await [\w.]+\([^()\n]*\)) \{/g;
  let source = text.replace(binding, '$1($2) {').replace(cast, '($1 as? $2) ??')
    .replace(/(\(|:|return \(\w+,) *\(\) *\)/g, '$1 Void())')
    .replace(/: sending (?=\[)/g, ': ');

  // Swift 0.7.3 rejects conditional members of enums. Do not recover
  // unbalanced directives or drop the declarations of an inactive branch.
  const directive = /^([ \t]*)#(if|else|endif|elseif)\b/gm;
  const hasElse: boolean[] = [];
  for (const match of source.matchAll(directive)) {
    const kind = match[2];
    const top = hasElse.length - 1;
    if (kind === 'if') hasElse.push(false);
    else if (top < 0) return text;
    else if (kind === 'endif') hasElse.pop();
    else if (hasElse[top]) return text;
    else if (kind === 'else') hasElse[top] = true;
  }
  if (!hasElse.length) source = source.replace(directive, '$1//#$2');
  return source;
}
