/**
 * The third-party notices of a set of packages, as text: every licence and notice file they carry, word for word. Pure:
 * package folders in, text out, in one order whatever order they come in. It only reports what it cannot settle (a licence
 * nobody accepted, a package without a licence file, a text whose version moved); `noticeChoices.mjs` holds the decisions.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ACCEPTED, CHOICES, CONTAINED, REFUSED, SUPPLIED, VENDORED } from './noticeChoices.mjs';
import { foldLineEndings, textSha256 } from './textHash.mjs';

const LICENSE_FILE = /^(licen[cs]e|copying|copyright|unlicense|notice|third.?party)/i;
const THIRD_PARTY_FILE = /^(notice|third.?party)/i;
const LICENSE_DIR = /^licen[cs]es?$/i;
const CODE_FILE = /\.([cm]?[jt]sx?|json|map|css|html)$/i;
const GPL_TEXT = /GNU (AFFERO |LESSER )?GENERAL PUBLIC LICENSE/i;
/** Our own packages: their LICENSE is ours, so only the notices of what they contain count. */
const OWN = /^@(seanhogg|builderforce)\//;
export const isOwnPackage = (name) => OWN.test(name);
const RULE = '-'.repeat(78);

const TEXTS_DIR = new URL('./noticeTexts/', import.meta.url);
const readSupplied = (file) => readFileSync(new URL(file, TEXTS_DIR), 'utf8');

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Only line endings and blank lines around a text are touched. */
export const tidy = (text) => foldLineEndings(text).replace(/^(?:[ \t]*\n)+|\s+$/g, '');

/** The files of a package folder that carry a licence or a notice, also those in a LICENSES folder. */
export function legalFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (LICENSE_DIR.test(name) && statSync(join(dir, name)).isDirectory()) return readdirSync(join(dir, name)).map((file) => `${name}/${file}`).filter((file) => statSync(join(dir, file)).isFile());
    return LICENSE_FILE.test(name) && statSync(join(dir, name)).isFile() ? [name] : [];
  }).filter((name) => !CODE_FILE.test(name)).sort(byText);
}

/** Those of them that are the package's licence: a NOTICE, a list of others' licences or an empty file is none. */
export const licenceFiles = (dir, names) => names.filter((name) => !THIRD_PARTY_FILE.test(basename(name)) && tidy(readFileSync(join(dir, name), 'utf8')) !== '');

/** The licence a manifest declares, as one expression; `null` for none. The old forms are an object and a list. */
export function declaredLicence({ license, licenses }) {
  const names = [license ?? licenses ?? []].flat().map((entry) => (typeof entry === 'string' ? entry : entry?.type)).filter(Boolean);
  return names.length > 0 ? names.join(' AND ') : null;
}

/** Whether every licence an expression names is accepted. One that offers a choice with any other needs an entry in CHOICES. */
export function isAccepted(expression, accepted = ACCEPTED) {
  const names = expression.split(/[()\s]+/).filter((word) => word && !/^(AND|OR)$/.test(word));
  return names.length > 0 && names.every((name) => accepted.includes(name));
}

function repositoryUrl({ repository, homepage, name }) {
  const url = typeof repository === 'string' ? repository : repository?.url;
  if (!url) return homepage ?? `https://www.npmjs.com/package/${name}`;
  if (/^(github:)?[\w.-]+\/[\w.-]+$/.test(url)) return `https://github.com/${url.replace('github:', '')}`;
  return url.replace(/^git\+/, '').replace(/^(git|ssh):\/\/(git@)?/, 'https://').replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '');
}

/** Where a supplied text comes from, in words for the notice. */
function suppliedRemark({ declared, texts, remark }) {
  const urls = texts.map(({ url }) => url).join(' and ');
  if (!declared) return `The package has no licence file. This is ${urls}${remark ? `. ${remark}` : ''}`;
  return `Licensed under ${declared.expression}, by its package.json. By ${declared.by}. It publishes no licence text${urls ? `; this is the standard one, ${urls}` : ''}.`;
}

/** The texts of a SUPPLIED entry, or what is wrong with it. */
function suppliedTexts({ name, texts }, read) {
  const loaded = texts.map(({ file, sha256 }) => ({ file, text: read(file), sha256 }));
  const wrong = loaded.filter(({ text, sha256 }) => textSha256(text) !== sha256);
  return { texts: loaded.map(({ text }) => tidy(text)), problems: wrong.map(({ file }) => `${name}: noticeTexts/${file} is not the pinned text`) };
}

/**
 * Whether a package may be used under what it declares: the one rule for an installed package and for one that lies in a
 * folder of another. Accepted is what ACCEPTED lists, and what CHOICES decided for this package.
 *
 * @param {{ name: string, version: string | null, label: string, expression: string | null, legal: string[], licences: string[] }} pack
 *   `legal`: the paths of its licence and notice files. `licences`: those that are its own licence.
 * @returns {{ choice: object | undefined, problems: string[] }}
 */
export function licenceDecision({ name, version, label, expression, legal, licences }, { choices = CHOICES, accepted = ACCEPTED, refused = REFUSED } = {}) {
  const problems = [];
  const reason = refusedReason(name, version, refused);
  if (reason) problems.push(`${label} is refused: ${reason} (REFUSED in scripts/lib/noticeChoices.mjs)`);
  const choice = choices.find((entry) => entry.name === name);
  if (choice) {
    if (choice.expression !== expression) problems.push(`${label} declares ${expression ?? 'no licence'}; CHOICES in scripts/lib/noticeChoices.mjs was decided for ${choice.expression ?? 'none'}`);
    if (choice.sha256 && !legal.some((file) => textSha256(readFileSync(file, 'utf8')) === choice.sha256)) problems.push(`${label}: its licence file is not the one CHOICES in scripts/lib/noticeChoices.mjs was decided for`);
  } else if (expression === null || !isAccepted(expression, accepted)) {
    problems.push(`${label} declares ${expression ?? 'no licence'}, which nobody accepted: ask, then add it to scripts/lib/noticeChoices.mjs`);
  }
  // What a manifest says and what the licence file is can differ: libsignal 6 would pass as MIT with a GPL text.
  if (!choice && expression !== null && !/GPL/.test(expression) && licences.some((file) => GPL_TEXT.test(readFileSync(file, 'utf8')))) {
    problems.push(`${label} declares ${expression}, and its licence file is or contains a GNU licence: ask, then add it to CHOICES in scripts/lib/noticeChoices.mjs`);
  }
  return { choice, problems };
}

/** Why a version must not be used (REFUSED), or `null`. */
export function refusedReason(name, version, refused = REFUSED) {
  const inOrder = (...versions) => versions.every((next, at) => at === 0 || versions[at - 1].localeCompare(next, 'en', { numeric: true }) <= 0);
  return refused.find((entry) => entry.name === name && (!version || inOrder(entry.from, version, entry.to)))?.reason ?? null;
}

/**
 * @typedef {{ name: string, version: string | null, url: string, remarks: string[], texts: string[] }} Notice
 *
 * One package's notice (`null` when it needs none), and what stops it.
 * @returns {{ notice: Notice | null, problems: string[] }}
 */
export function packageNotice(dir, { choices = CHOICES, supplied = SUPPLIED, accepted = ACCEPTED, refused = REFUSED, read = readSupplied } = {}) {
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const { name, version } = manifest;
  const label = `${name} ${version}`;
  const own = isOwnPackage(name);
  const choice = choices.find((entry) => entry.name === name);
  const names = legalFiles(dir).filter((file) => (!own || THIRD_PARTY_FILE.test(file)) && !choice?.omit?.includes(file));
  const notice = { name, version, url: repositoryUrl(manifest), remarks: [], texts: names.map((file) => tidy(readFileSync(join(dir, file), 'utf8'))).filter(Boolean) };
  if (own) return { notice: notice.texts.length > 0 ? notice : null, problems: [] };

  const expression = declaredLicence(manifest);
  const licences = licenceFiles(dir, names);
  const inDir = (files) => files.map((file) => join(dir, file));
  const { problems } = licenceDecision({ name, version, label, expression, legal: inDir(names), licences: inDir(licences) }, { choices, accepted, refused });
  if (choice) notice.remarks.push(choice.statement);
  if (licences.length === 0) {
    const versions = supplied.filter((candidate) => candidate.name === name);
    const entry = versions.find((candidate) => candidate.version === version);
    if (versions.length === 0) problems.push(`${label} carries no licence file: add its upstream text to SUPPLIED in scripts/lib/noticeChoices.mjs`);
    else if (!entry) problems.push(`${label} carries no licence file, and SUPPLIED in scripts/lib/noticeChoices.mjs has the text of ${versions.map((known) => known.version).join(' and ')}: compare it again`);
    else {
      const loaded = suppliedTexts(entry, read);
      notice.texts = [...loaded.texts, ...notice.texts];
      problems.push(...loaded.problems);
      if (entry.declared && entry.declared.expression !== expression) problems.push(`${label} declares ${expression ?? 'no licence'}; SUPPLIED in scripts/lib/noticeChoices.mjs was decided for ${entry.declared.expression}`);
      notice.remarks.push(suppliedRemark(entry));
    }
  }
  return { notice, problems };
}

/** The notice of something that is no installed package (a grammar), from an entry shaped as those of SUPPLIED. */
export function suppliedNotice(entry, { read = readSupplied } = {}) {
  const { texts, problems } = suppliedTexts(entry, read);
  return { notice: { name: entry.name, version: entry.version, url: entry.texts[0].url, remarks: entry.remark ? [entry.remark] : [], texts }, problems };
}

/**
 * The notices of what the packages `notices` names carry inside, by the CONTAINED table.
 * `without`: the versions (`<name> <version>`) someone read that carry none of it.
 */
export function containedNotices(notices, { contained = CONTAINED, read = readSupplied, without = [] } = {}) {
  const found = { notices: [], problems: [] };
  for (const { name, version } of notices) {
    const entries = contained.filter(({ inside }) => inside.name === name);
    const held = entries.filter(({ inside }) => inside.version === version);
    if (entries.length > 0 && held.length === 0 && !without.includes(`${name} ${version}`)) {
      const known = [...new Set(entries.map(({ inside }) => inside.version))].join(' and ');
      found.problems.push(`${name} is ${version}; CONTAINED in scripts/lib/noticeContained.mjs says what ${known} carries inside: look again`);
    }
    for (const entry of held) {
      const { notice, problems } = suppliedNotice(entry, { read });
      found.notices.push(notice);
      found.problems.push(...problems);
    }
  }
  return found;
}

/** The notices of the scripts copied into `dir`, by the VENDORED table. Every file there must be in it, unchanged. */
export function vendoredNotices(dir, { vendored = VENDORED, read = readSupplied } = {}) {
  const found = { notices: [], problems: [] };
  for (const file of readdirSync(dir).sort(byText)) {
    const entry = vendored.find(({ script }) => script === file);
    if (!entry || textSha256(readFileSync(join(dir, file), 'utf8')) !== entry.scriptSha256) {
      found.problems.push(`${join(dir, file)} is not the script VENDORED in scripts/lib/noticeChoices.mjs describes: read its version and licence`);
      continue;
    }
    const { notice, problems } = suppliedNotice(entry, { read });
    found.notices.push(notice);
    found.problems.push(...problems);
  }
  return found;
}

/** The packages under a shipped `node_modules` without a licence file of their own. */
export function installedWithoutLicence(nodeModules) {
  const lacking = [];
  for (const entry of readdirSync(nodeModules, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dir = join(nodeModules, entry.name);
    if (entry.name.startsWith('@')) { lacking.push(...installedWithoutLicence(dir)); continue; }
    const files = readdirSync(dir);
    if (files.includes('node_modules')) lacking.push(...installedWithoutLicence(join(dir, 'node_modules')));
    if (!files.includes('package.json') || licenceFiles(dir, legalFiles(dir)).length > 0) continue;
    const { name, version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    lacking.push({ name, version });
  }
  return lacking;
}

/**
 * The notices as one text. A text several packages carry stands once, under the list of those packages; two texts that
 * differ in one character, such as a copyright line, are two texts. Packages that publish no text stand together. `noticedVersions` (`bundledPackages.mjs`) reads the titles.
 *
 * @param {string} intro
 * @param {Notice[]} notices
 */
export function renderNotices(intro, notices) {
  const label = ({ name, version }) => (version ? `${name} ${version}` : name);
  const groups = new Map();
  for (const notice of notices) {
    for (const text of notice.texts.length > 0 ? notice.texts : ['']) {
      const users = groups.get(text) ?? groups.set(text, new Map()).get(text);
      users.set(`${label(notice)}\n${notice.url}`, notice);
    }
  }
  const sections = [...groups].map(([text, users]) => {
    const sorted = [...users].sort(([a], [b]) => byText(a, b)).map(([, notice]) => notice);
    const lines = sorted.flatMap((notice) => [`${label(notice)}: ${notice.url}`, ...notice.remarks.map((remark) => `  ${remark}`)]);
    return { key: `${label(sorted[0])}\n${text}`, text: `${RULE}\n${[...new Set(sorted.map(label))].join(', ')}\n${RULE}\n\n${lines.join('\n')}${text && `\n\n${text}`}` };
  });
  return `${[intro, ...sections.sort((a, b) => byText(a.key, b.key)).map(({ text }) => text)].join('\n\n\n')}\n`;
}
