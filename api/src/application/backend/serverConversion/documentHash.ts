/**
 * The identity of a handler document — what a person approved, and what conversion
 * wrote. Key-order independent, and blind to the `source` block (which carries the
 * hash itself and conversion's own bookkeeping).
 *
 *   • approval (M3): the panel shows a document with its hash; `apply` writes it only
 *     when the document it would write still has that hash, so a proposal file swapped
 *     between "approve" and "apply" is refused, never written.
 *   • ownership: conversion records the hash of what it wrote in `source.docHash`; a
 *     stored document that no longer hashes to it was edited by a person.
 */

import { sha256Hex } from '../../../domain/shared/hash';
import { stableStringify } from '../../../domain/shared/stableStringify';

export async function documentHash(document: Record<string, unknown>): Promise<string> {
  const { source: _source, ...rest } = document;
  return sha256Hex(stableStringify(rest));
}

/**
 * What a person approves for a rule handler or an agent proposal: its document AND the
 * classifier version used for its route. An approval given under an older rule set
 * therefore no longer matches once `CLASSIFIER_VERSION` moves — the route is shown again
 * and re-approved, never re-written on a stale approval.
 */
export async function ruleApprovalHash(document: Record<string, unknown>, classifier: number): Promise<string> {
  return sha256Hex(stableStringify({ document: await documentHash(document), classifier }));
}
