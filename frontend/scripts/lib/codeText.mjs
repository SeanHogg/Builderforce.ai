/** What stands for each character inside a string, a template or a regular expression. */
export const FILLED = '\x01';

const STOPS = /['"`/{}]/g;
const TEMPLATE_STOPS = /\\[\s\S]|`|\$\{/g;
const REGEX = /\/(?![/*])(?:[^\\/[\n]|\\.|\[(?:[^\\\]\n]|\\.)*\])+\//y;
const QUOTED = { "'": /'(?:[^'\\\n]|\\[\s\S])*'/y, '"': /"(?:[^"\\\n]|\\[\s\S])*"/y };
/** A word a string or a regular expression can follow. After any other word a quote is an apostrophe and a slash divides. */
const KEYWORD = /(?:^|[^\w$.])(?:from|import|export|return|case|typeof|in|of|as|default|else|await|yield|void|delete|new|throw|extends)$/;
const wordy = (code) => code > 127 || code === 36 || code === 95 || (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
const blank = (text) => text.replace(/[^\n]/g, ' ');

/** The match of a sticky `pattern` that starts at `at`, as the index after it; -1 when there is none. */
function endAt(pattern, source, at) {
  pattern.lastIndex = at;
  return pattern.test(source) ? pattern.lastIndex : -1;
}

/** Whether a string (`near` is the character right before) or a regular expression (the last one that is not a space) can start here. */
function canStart(source, at, regex) {
  let before = at - 1;
  if (regex) while (before >= 0 && (source[before] === ' ' || source[before] === '\n' || source[before] === '\t' || source[before] === '\r')) before -= 1;
  if (before < 0) return true;
  if (wordy(source.charCodeAt(before))) return KEYWORD.test(source.slice(Math.max(0, before - 11), before + 1));
  if (!regex) return true;
  // `=>` opens one, the `>` of a tag does not; neither does `</` nor `/>`.
  return source[before] === '>' ? source[before - 1] === '=' : source[at + 1] !== '>' && '(,=:[!&|?{;+*%~^'.includes(source[before]);
}

/**
 * `source` with only its code left: comments are blank, and what strings, templates and regular expressions hold is `FILLED`.
 * Their quotes stay, and so does the code inside `${…}`. Every offset is the one of the source. One pass over the file.
 *
 * It is not a parser: the text between JSX tags is read as code. An apostrophe or a slash there opens nothing (`canStart`),
 * and a template that never closes is no template: the file is then read once more with its backticks as plain characters.
 */
export function codeText(source, templates = true) {
  const out = [];
  let done = 0;
  const put = (start, end, text) => { out.push(source.slice(done, start), text); done = end; };
  const inside = []; // the brace depth at each `${` that is open
  let depth = 0;
  let at = 0;
  /** From `from`, inside a template, to after its end or after its next `${`. */
  const template = (from) => {
    TEMPLATE_STOPS.lastIndex = from;
    for (let stop = TEMPLATE_STOPS.exec(source); stop; stop = TEMPLATE_STOPS.exec(source)) {
      if (stop[0][0] === '\\') continue;
      put(from, stop.index, FILLED.repeat(stop.index - from));
      if (stop[0] !== '`') inside.push(depth);
      return stop.index + stop[0].length;
    }
    return -1;
  };
  for (;;) {
    STOPS.lastIndex = at;
    const stop = STOPS.exec(source);
    if (!stop) break;
    const [mark] = stop;
    at = stop.index + 1;
    if (mark === '{') depth += 1;
    else if (mark === '}') {
      if (inside.length && inside.at(-1) === depth) { inside.pop(); at = template(at); } else depth -= 1;
    } else if (mark === '`') {
      if (templates) at = template(at);
    } else if (mark !== '/') {
      const end = canStart(source, stop.index, false) ? endAt(QUOTED[mark], source, stop.index) : -1;
      if (end > 0) { put(at, end - 1, FILLED.repeat(end - 1 - at)); at = end; }
    } else if (source[at] === '/' && source[at - 2] !== ':') { // `://` is an address in JSX text
      const line = source.indexOf('\n', at);
      const end = line < 0 ? source.length : line;
      put(at - 1, end, blank(source.slice(at - 1, end)));
      at = end;
    } else if (source[at] === '*') {
      const close = source.indexOf('*/', at + 1);
      if (close > 0) { put(at - 1, close + 2, blank(source.slice(at - 1, close + 2))); at = close + 2; }
    } else {
      const end = canStart(source, stop.index, true) ? endAt(REGEX, source, stop.index) : -1;
      if (end > 0) { put(at, end - 1, FILLED.repeat(end - 1 - at)); at = end; }
    }
    if (at < 0) return codeText(source, false);
  }
  if (inside.length) return codeText(source, false);
  out.push(source.slice(done));
  return out.join('');
}
