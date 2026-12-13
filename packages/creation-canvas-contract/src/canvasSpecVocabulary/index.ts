/**
 * The spec-driven kinds' field names and flags, by family — the contract's ONE copy (WC-G022).
 *
 * Every spec family's table is here, and its frontend spec takes every field's name and flags from `specFlags`. The frontend
 * derivations (`specMutableFields`, the content-field list) and the API's canvas tools read these tables, so a kind's accepted
 * fields, its bookkeeping and its empty-shell check cannot differ between the browser and the server. Bookkeeping is a property
 * of the KIND's own field row, never a board-wide name list: a name that is bookkeeping on one kind stays authored on another.
 */
import { COMMON_SPEC_FIELDS, type CommonSpecFieldName } from './common.js';
import { ACADEMIC_SPEC_FLAGS } from './academic.js';
import { CAREER_SPEC_FLAGS } from './career.js';
import { DATA_ARCHITECTURE_SPEC_FLAGS } from './dataArchitecture.js';
import { DATA_SCIENCE_SPEC_FLAGS } from './dataScience.js';
import { FOUNDER_SPEC_FLAGS } from './founder.js';
import { HIRING_SPEC_FLAGS } from './hiring.js';
import { LEGAL_SPEC_FLAGS } from './legal.js';
import { MARKETING_SPEC_FLAGS } from './marketing.js';
import { MODEL_SPEC_FLAGS } from './model.js';
import { OPERATIONS_SPEC_FLAGS } from './operations.js';
import { PEOPLE_SPEC_FLAGS } from './people.js';
import { SELL_MOTION_SPEC_FLAGS } from './sellMotion.js';
import { SHARED_SPEC_FLAGS } from './shared.js';
import type { SpecFieldIdentity, SpecFlagSet, SpecKindFlags } from './types.js';

export * from './types.js';
export * from './common.js';

/**
 * Each family's table, keyed by the id the frontend registers its spec set under (`registerSpecObjectSet({ id })`), plus the
 * data-architecture module, which is not a spec set because its kinds have bespoke bodies.
 */
export const SPEC_FAMILY_TABLES = {
  founder: FOUNDER_SPEC_FLAGS,
  academic: ACADEMIC_SPEC_FLAGS,
  hiring: HIRING_SPEC_FLAGS,
  career: CAREER_SPEC_FLAGS,
  people: PEOPLE_SPEC_FLAGS,
  shared: SHARED_SPEC_FLAGS,
  dataScience: DATA_SCIENCE_SPEC_FLAGS,
  operations: OPERATIONS_SPEC_FLAGS,
  legal: LEGAL_SPEC_FLAGS,
  sellMotion: SELL_MOTION_SPEC_FLAGS,
  model: MODEL_SPEC_FLAGS,
  marketing: MARKETING_SPEC_FLAGS,
  dataArchitecture: DATA_ARCHITECTURE_SPEC_FLAGS,
} as const satisfies Record<string, Readonly<Record<string, SpecKindFlags>>>;

export type SpecFamilyId = keyof typeof SPEC_FAMILY_TABLES;

const KIND_TABLES = new Map<string, SpecKindFlags>(
  Object.values(SPEC_FAMILY_TABLES).flatMap((kinds) => Object.entries(kinds as Record<string, SpecKindFlags>)),
);

/** One kind's fields and flags in declaration order, or undefined when the kind is not spec-driven. */
export function specKindFlags(kind: string): SpecKindFlags | undefined {
  return KIND_TABLES.get(kind);
}

/**
 * A frontend spec field's identity: its name and flags, read from the contract so the frontend declares neither. A name the table
 * does not list throws at module load, which is how a typo or a drifted field fails the first test that imports the spec.
 */
export function specFlags(family: SpecFamilyId, kind: string, name: string): SpecFieldIdentity {
  const flags = (SPEC_FAMILY_TABLES[family] as Record<string, SpecKindFlags>)[kind]?.[name];
  if (!flags) throw new Error(`The contract's ${family} vocabulary declares no field "${name}" on kind "${kind}".`);
  return identityOf(name, flags);
}

/** The identity of a shared field (`sources`, `summary`, `confidentiality`, …), for the constants the frontend spreads into many kinds. */
export function specCommonFlags(name: CommonSpecFieldName): SpecFieldIdentity {
  return identityOf(name, COMMON_SPEC_FIELDS[name]);
}

function identityOf(name: string, flags: SpecFlagSet): SpecFieldIdentity {
  return {
    name,
    ...(flags.derived ? { derived: true } : {}),
    ...(flags.restricted ? { restricted: true } : {}),
    ...(flags.bookkeeping ? { bookkeeping: true } : {}),
    ...(flags.deadline ? { deadline: true } : {}),
  };
}

const namesOf = (kind: string, keep: (flags: SpecFlagSet) => boolean): readonly string[] =>
  Object.entries(specKindFlags(kind) ?? {}).filter(([, flags]) => keep(flags)).map(([name]) => name);

const isAuthorable = (flags: SpecFlagSet) => !flags.derived && !flags.computed && !flags.restricted;

/** The fields a model may author on a spec kind: `content` plus every field that is not derived, computed or restricted. */
export function specKindMutableFields(kind: string): readonly string[] | undefined {
  return specKindFlags(kind) ? ['content', ...namesOf(kind, isAuthorable)] : undefined;
}

/** The STORED evidence fields of a spec kind: derived, and not computed or restricted. A generator writes them; the model only reads. */
export function specKindStoredDerivedFields(kind: string): readonly string[] {
  return namesOf(kind, (flags) => !!flags.derived && !flags.computed && !flags.restricted);
}

/** The authored fields of a spec kind, WITHOUT the `content` every kind carries. */
export function specKindAuthoredFields(kind: string): readonly string[] {
  return namesOf(kind, isAuthorable);
}

/** The fields of THIS kind that are bookkeeping, derived or computed: present on an empty object, so not evidence of authored work. */
export function specKindBookkeepingFields(kind: string): readonly string[] {
  return namesOf(kind, (flags) => !!(flags.bookkeeping || flags.derived || flags.computed));
}

/** The fields of this kind that are not bookkeeping — its own row decides, never another kind's field of the same name. */
export function specKindContentFields(kind: string, own: readonly string[]): readonly string[] {
  const bookkeeping = new Set(specKindBookkeepingFields(kind));
  return own.filter((field) => !bookkeeping.has(field));
}
