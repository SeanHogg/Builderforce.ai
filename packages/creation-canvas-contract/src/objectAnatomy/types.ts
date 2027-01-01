/**
 * OBJECT ANATOMY: how any board object is read once a person goes inside it (docs/specs/agent-world-systems.md §7).
 *
 * Three readings of one object. `parts` are the rooms, `flow` is what passes between them, `checks` are the rules it is held to.
 * An anatomy is a pure function of {@link AnatomyInput}: no network, no React, no three.js, and no clock. Whatever it cannot work
 * out from the board (server records, and verdicts owned by an engine elsewhere) arrives in `readings`.
 *
 * Nothing here is prose. Words are {@link AnatomyText}: a catalog key and its values, or text a person wrote.
 */
import type { AnatomyKind, AnatomyReadingsByKind } from './readings.js';

/** A catalog message, text taken from the object itself, or several of either. */
export type AnatomyText =
  | { readonly key: string; readonly values?: Readonly<Record<string, AnatomyTextValue>> }
  | { readonly literal: string }
  /** An ISO day or moment, written the way the reader's language writes dates. */
  | { readonly date: string }
  /** `items` are joined the way the reader's language lists things; `sentences` simply follow each other. */
  | { readonly list: readonly AnatomyText[]; readonly join: 'items' | 'sentences' };

export type AnatomyTextValue = string | number | AnatomyText;

/** One object on the board. `data` is what the card stores. */
export interface AnatomyObject {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly data: Readonly<Record<string, unknown>>;
}

/** One connection, pointing the way it was drawn. `kind` is a `CreationConnectionKind`. */
export interface AnatomyConnection {
  readonly fromId: string;
  readonly toId: string;
  readonly kind: string;
  readonly label?: string;
}

export interface AnatomyBoard {
  readonly objects: readonly AnatomyObject[];
  readonly connections: readonly AnatomyConnection[];
}

/** How a host names a field and words a value it computed. Both may decline, and the anatomy then uses its own words. */
export interface AnatomyDescriber {
  label(kind: string, field: string): AnatomyText | undefined;
  value(object: AnatomyObject, field: string): AnatomyText | undefined;
}

export interface AnatomyInput<K extends AnatomyKind = AnatomyKind> {
  readonly object: AnatomyObject;
  readonly board: AnatomyBoard;
  /** Absent, or absent in part, means "not read yet". A check that needs it answers `unknown`. */
  readonly readings?: AnatomyReadingsByKind[K];
  readonly describe?: AnatomyDescriber;
}

/** What a part looks like. The view maps each to its own drawing. */
export type AnatomyIcon =
  | 'text' | 'list' | 'number' | 'date' | 'link' | 'media' | 'data' | 'people' | 'message' | 'sender' | 'page' | 'step'
  | 'check' | 'money' | 'target' | 'connection';

/** Where a part is edited: a field of this object, or another object on the board. This is what a Fix action opens. */
export type AnatomyEditTarget = { readonly field: string } | { readonly objectId: string };

export interface ObjectPart {
  /** Unique within the object, children included. */
  readonly id: string;
  readonly name: AnatomyText;
  readonly icon: AnatomyIcon;
  readonly detail?: AnatomyText;
  /** False when nothing has been written there yet. An empty room is still a room. */
  readonly filled: boolean;
  readonly children?: readonly ObjectPart[];
  /** The board object this part IS, so entering the part enters that object. */
  readonly objectId?: string;
  readonly edit?: AnatomyEditTarget;
}

/** A hop is counted, or it is not. An unmeasured hop never carries a number, so it cannot be drawn as zero. */
export type FlowMeasure =
  | { readonly state: 'measured'; readonly count: number }
  | { readonly state: 'not_measured' };

export interface AnatomyFlowNode {
  readonly id: string;
  readonly label: AnatomyText;
  /** A general diagram node kind (`participant`, `data`, …). */
  readonly kind: string;
  readonly partId?: string;
  readonly objectId?: string;
}

export interface AnatomyFlowEdge {
  readonly from: string;
  readonly to: string;
  readonly kind: string;
  readonly measure: FlowMeasure;
  readonly label?: AnatomyText;
}

export interface AnatomyFlow {
  readonly nodes: readonly AnatomyFlowNode[];
  readonly edges: readonly AnatomyFlowEdge[];
}

/** `unknown` means the evidence is missing. It is not a pass and not a failure. */
export type AnatomyCheckState = 'pass' | 'fail' | 'unknown';

export interface AnatomyCheck {
  /** Stable id of the rule, unique within one reading. */
  readonly rule: string;
  readonly state: AnatomyCheckState;
  readonly label: AnatomyText;
  readonly detail?: AnatomyText;
  /** The part the rule is about. Always an id `parts` returns. */
  readonly partId?: string;
  /** Set on a failed rule that advises rather than blocks. */
  readonly advisory?: true;
}

export interface ObjectAnatomy<K extends AnatomyKind = AnatomyKind> {
  parts(input: AnatomyInput<K>): ObjectPart[];
  flow(input: AnatomyInput<K>): AnatomyFlow;
  checks(input: AnatomyInput<K>): AnatomyCheck[];
}
