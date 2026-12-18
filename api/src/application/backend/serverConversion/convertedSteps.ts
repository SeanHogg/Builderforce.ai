/**
 * The handler steps a converted route may use, with the line the `server-to-handlers`
 * skill documents each by — ONE list, read by the skill's readme
 * (`artifact/builtinSkills.ts`), the agent's brief (`agentRun.conversionBrief`) and the
 * proposal gate (`validateProposal.outOfScopeStep`), so what the agent is told and what
 * it is checked against cannot drift (round 5, M2).
 *
 * Every handler step kind except `entity`, which reads the WORKSPACE's own domain data
 * that no hand-written server ever had. Pure data: the skill registry imports it.
 */

import type { HandlerStep } from '../handlerSpec';

/** The builtin skill a conversion run loads — the one spelling: its registry key and the brief both read it. */
export const SERVER_TO_HANDLERS_SKILL = 'server-to-handlers';

export type ConvertedStepKind =Exclude<HandlerStep['kind'], 'entity'>;

export const CONVERTED_STEP_DOCS: Readonly<Record<ConvertedStepKind, string>> = {
  set: '- set: { "kind": "set", "id", "value": "<template>" } binds a string.',
  data: '- data: { "kind": "data", "id", "collection": "srv-<name>", "limit"?: n, "matchField"?: "<field>", "matchValue"?: "<template>" } reads a conversion-owned collection → { collection, count, records }.',
  dataWrite: '- dataWrite: { "kind": "dataWrite", "id", "collection": "srv-<name>", "record": { ...templates } | "{{body}}" } appends ONE record → { collection, id }. Append-only; the name is a literal.',
  connector: '- connector: { "kind": "connector", "id", "connector": "<catalog key>", "action": "<action key>", "input": { ...templates } } calls a connected connector.',
  llm: '- llm: { "kind": "llm", "id", "prompt": "<template>", "system"?: "<template>" } one model turn → text.',
};

export const CONVERTED_STEP_KINDS = Object.keys(CONVERTED_STEP_DOCS) as ConvertedStepKind[];

export const isConvertedStepKind = (kind: string): kind is ConvertedStepKind =>
  Object.prototype.hasOwnProperty.call(CONVERTED_STEP_DOCS, kind);

/** The collection rule, worded once for the skill and the brief. */
export const CONVERTED_COLLECTION_RULE =
  'A data or dataWrite step may use ONLY a conversion-owned `srv-` collection: the server\'s in-memory array `todos` is kept in `srv-todos`, never in a collection the site already has. There is no entity step.';
