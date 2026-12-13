/**
 * The shared types and flag constants of the spec-driven kinds' DATA — what each kind's fields are called and who may write or
 * read them (WC-G022). The frontend specs (`frontend/src/lib/*Objects.ts`) keep everything that needs a browser (render style,
 * label, hint, `derive` closures) and take the name and flags from here through `specFlags`, so a field is declared once.
 */

/** The flags a field may carry. A flag is absent when false, so a plain authored field is `{}`. */
export interface SpecFlagSet {
  /** Written by a mechanism, never by a model patch (a mark, a ledger, a split). The model may read it. */
  readonly derived?: true;
  /** The model may neither write nor read it (self-identified EEO data). */
  readonly restricted?: true;
  /** Identity or bookkeeping rather than work: excluded from the empty-shell check. */
  readonly bookkeeping?: true;
  /** A date the object is judged against (a renewal, a due date) that a `trigger` can watch. */
  readonly deadline?: true;
  /** COMPUTED at render time from the rest of the object by a `derive` closure the frontend attaches; never stored, never authorable. */
  readonly computed?: true;
}

/** One kind's fields in declaration order: field name to its flags. */
export type SpecKindFlags = Readonly<Record<string, SpecFlagSet>>;

/** The flag sets a table writes. `NONE` is an ordinary authored field. */
export const SPEC_FLAGS = {
  none: {},
  bookkeeping: { bookkeeping: true },
  derived: { derived: true },
  derivedBookkeeping: { derived: true, bookkeeping: true },
  restrictedBookkeeping: { restricted: true, bookkeeping: true },
  deadline: { deadline: true },
  bookkeepingDeadline: { bookkeeping: true, deadline: true },
  derivedDeadline: { derived: true, deadline: true },
  /** Computed at render time by a frontend `derive` closure: never stored, never authorable. */
  computed: { computed: true },
  /** A board-reference field the frontend computes (`boardRefField`): derived and computed. */
  computedDerived: { derived: true, computed: true },
} as const satisfies Record<string, SpecFlagSet>;

/** What `specFlags` hands a frontend field: its name and the flags the frontend `SpecField` understands (`computed` is expressed there by `derive`). */
export interface SpecFieldIdentity {
  readonly name: string;
  readonly derived?: boolean;
  readonly restricted?: boolean;
  readonly bookkeeping?: boolean;
  readonly deadline?: boolean;
}
