import type { SourceReport } from "./sourcePerformance.js";

type Token = { word:string; line:number; depth:number };
// A deliberately limited SQL subset. Quoted content is opaque. Never run SQL.
function tokenize(source:string) {
  const tokens: Token[] = [];
  const pattern = /\s+|--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\x60[^\x60]*\x60|\[[^\]]*\]|[A-Za-z_][\w$]*|\d+(?:\.\d+)?|[(),.*=<>!:+%?;/|-]/gy;
  let line = 1, depth = 0;
  while (pattern.lastIndex < source.length) {
    const raw = pattern.exec(source)?.[0];
    if (!raw || (raw === "/" && source[pattern.lastIndex] === "*")) return;
    if (!/^(?:\s|--|\/\*)/.test(raw)) {
      if (raw === ")" && --depth < 0) return;
      const word = raw.startsWith("'") ? (raw.startsWith("'%") ? "wildcard" : "literal") :
        /^[A-Za-z_]/.test(raw) ? raw.toLowerCase() : raw.length > 1 ? "value" : raw;
      tokens.push({word,line,depth});
      if (raw === "(" && ++depth > 128) return;
    }
    line += raw.split("\n").length-1;
  }
  return depth === 0 ? tokens : undefined;
}

export function inspectSql(source:string): SourceReport | undefined {
  const tokens = tokenize(source);
  if (!tokens?.length) return;
  const result: SourceReport = { scopes:[],operations:[],findings:[],truncated:false };
  let start = 0;
  for (let i=0; i<=tokens.length; i++) {
    if (i < tokens.length && tokens[i]!.word !== ";") continue;
    const statement = tokens.slice(start,i);
    start = i+1;
    if (!statement.length) continue;
    const first = statement[0]!;
    if (!["select","with","update","delete","insert"].includes(first.word) || statement.length < 2) return;
    const scope = "statement " + (result.scopes.length+1);
    if (result.scopes.length >= 64) { result.truncated = true; break; }
    result.scopes.push({name:scope,line:first.line,modeledGrowth:"unmeasured"});
    let predicate = false;
    for (const [index,token] of statement.entries()) {
      const {word,line,depth} = token;
      const next = statement[index+1]?.word, prev = statement[index-1]?.word;
      if (result.findings.length >= 64 || result.operations.length >= 128) { result.truncated = true; break; }
      function risk(rule:string,advice:string) { result.findings.push({scope,line,rule,advice}); }
      if (["select","update","delete","insert","join"].includes(word) || (word === "order" && next === "by"))
        result.operations.push({scope,line,operation:word,cost:"requires execution plan",iterations:0});
      if (word === "select" && (!next || next === "from")) return;
      if (word === "where" || word === "on" || word === "having") predicate = true;
      if (["order","group","from","select"].includes(word)) predicate = false;
      if (word === "*" && (prev === "select" || prev === "distinct" || prev === "."))
        risk("wide-projection","Project the needed columns to reduce reads and transfer size.");
      if (word === "join" && prev === "cross") risk("cross-join","Verify expected cardinality of the Cartesian product.");
      if (predicate && ["lower","upper","date","year","cast","coalesce","trim"].includes(word) && next === "(")
        risk("predicate-function","Check whether the function wraps an indexed column. Verify range or expression index use with EXPLAIN.");
      if ((word === "like" || word === "ilike") && next === "wildcard")
        risk("leading-wildcard","Check scan cost for suffix or substring search. Inspect the plan for an appropriate search index.");
      if (word === "select" && depth && prev === "(") risk("subquery","Check actual loops in the plan for repeated correlated work.");
    }
    if (result.truncated) break;
  }
  return result.scopes.length ? result : undefined;
}
