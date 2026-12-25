/**
 * The rule behind `check-license-files.mjs`: a package that declares MIT ships a LICENSE a copy can keep. That file
 * holds our copyright line and MIT's own condition that both notices stay in every copy.
 */

/** Our copyright line. The VS Code extension's names the company too ("Sean Hogg / BuilderForce"). */
const COPYRIGHT = /^Copyright \(c\) \d{4} Sean Hogg( \/ BuilderForce)?$/m;

/** MIT's grant and its condition, each on one line: a file is compared with its whitespace folded. */
const GRANT = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software';
const KEEP_NOTICE =
  'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.';

/** Tracked third-party trees keep their own licences. */
const THIRD_PARTY = /(^|\/)vendor\//;

/** What is wrong with the text of one LICENSE, `null` when the file does not exist. */
export function licenseTextProblems(text) {
  if (text === null) return ['LICENSE is missing'];
  const folded = text.replace(/\s+/g, ' ');
  return [
    ...(COPYRIGHT.test(text.replaceAll('\r\n', '\n')) ? [] : ['LICENSE lacks "Copyright (c) <year> Sean Hogg"']),
    ...(folded.includes(GRANT) && folded.includes(KEEP_NOTICE) ? [] : ['LICENSE lacks the full MIT permission notice']),
  ];
}

/**
 * @param {object} options
 * @param {string[]} options.files  Repo-relative POSIX paths; only `package.json` files are read.
 * @param {(file: string) => string | null} options.read  A file's text, `null` when it does not exist.
 * @returns {{ checked: string[], problems: string[] }}  The directories checked (`''` is the repo root) and what is wrong.
 */
export function licenseFileProblems({ files, read }) {
  const checked = [];
  const problems = [];
  const check = (dir) => {
    checked.push(dir);
    for (const problem of licenseTextProblems(read(`${dir}LICENSE`))) problems.push(`${dir || './'}: ${problem}`);
  };
  // The repo's own LICENSE is the one everything without a declared licence falls under.
  check('');
  // One pass: each manifest is read once, and a LICENSE only beside one that declares MIT.
  for (const file of files) {
    if (!/(^|\/)package\.json$/.test(file) || THIRD_PARTY.test(file)) continue;
    const text = read(file);
    const dir = file.slice(0, -'package.json'.length);
    if (dir && text !== null && JSON.parse(text).license === 'MIT') check(dir);
  }
  return { checked, problems };
}
