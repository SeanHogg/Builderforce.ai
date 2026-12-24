import { readFileSync } from "node:fs";
import { duplicateSyntaxPort } from "../../parse/node/duplicateSyntax.js";
import { syntaxFingerprint } from "./syntaxFingerprint.js";

const port = duplicateSyntaxPort();
for (const file of process.argv.slice(2)) {
  const errors: unknown[] = [];
  const fp = await syntaxFingerprint(file.replace(/\\/g, "/"), readFileSync(file, "utf8").replace(/\r\n/g, "\n"), "h", port, (e) => errors.push(e));
  console.log(file, fp.parseErrors ?? "", errors.map(String).join("; "));
  for (const u of fp.units) console.log(`  ${u.language} ${u.kind} ${u.name} ${u.startLine}-${u.endLine} tok=${u.tokens} arity=${u.arity} exp=${u.exported} test=${u.test ?? ""}`);
}
