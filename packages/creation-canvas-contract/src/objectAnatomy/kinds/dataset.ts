/** A dataset: its columns, the contract they are held to, and what reads it. The contract's verdict is the data engine's. */
import type { DatasetReadings } from '../readings.js';
import { boundedFlow, hop, measureOf, neighboursOf, objectName } from '../flow.js';
import { check, connectedPart, MAX_CHILDREN, partOfFields } from '../parts.js';
import { literal, message, messageAt, nameOr, textOf } from '../text.js';
import type { AnatomyCheck, AnatomyInput, AnatomyObject, AnatomyText, ObjectAnatomy } from '../types.js';

type Violation = NonNullable<DatasetReadings['violations']>[number];

/** Column names as stored: a name, or an object that carries one. */
function columnNames({ object, readings }: AnatomyInput<'dataset'>): string[] {
  const stored = Array.isArray(object.data.columns) ? object.data.columns : [];
  const names = stored.map((column) => (typeof column === 'string' ? column.trim() : textOf((column as { name?: unknown } | null)?.name)));
  // A column the contract declares is a part even when the data lacks it: that is what the check will point at.
  return [...new Set([...names, ...(readings?.contract?.columns ?? []).map(({ name }) => name)])].filter(Boolean);
}

/** Everything that reads this dataset: bound to it by id, or connected from it. */
function consumersOf({ object, board }: AnatomyInput): AnatomyObject[] {
  const connected = neighboursOf(board, object.id).filter(({ incoming }) => !incoming).map(({ object: other }) => other);
  const bound = board.objects.filter((other) => other.id !== object.id && other.data.sourceDatasetId === object.id);
  return [...new Map([...bound, ...connected].map((other) => [other.id, other])).values()];
}

const sourceName = ({ data }: AnatomyObject): AnatomyText =>
  nameOr(data.fileName ?? data.sourceUri, message('part.source'));

const columnDetail = (type: string | undefined, required: boolean | undefined): AnatomyText | undefined => {
  if (!type) return undefined;
  const named = messageAt(`creationCanvas.datasetColumnType_${type}`);
  return required ? { join: 'items', list: [named, message('detail.required')] } : named;
};

function violationCheck(violation: Violation, index: number, columns: readonly string[]): AnatomyCheck {
  const at = violation.column === undefined ? -1 : columns.indexOf(violation.column);
  return {
    rule: `contract:${violation.rule}:${index}`, state: 'fail', label: messageAt(`creationCanvas.node.contractViolation_${violation.rule}`),
    partId: at >= 0 && at < MAX_CHILDREN ? `column:${violation.column}` : at >= 0 ? 'columns' : 'contract',
    ...(violation.column ? { detail: literal(violation.column) } : {}),
    ...(violation.severity === 'warning' ? { advisory: true as const } : {}),
  };
}

export const datasetAnatomy: ObjectAnatomy<'dataset'> = {
  parts(input) {
    const { object, board, readings } = input;
    const columns = columnNames(input);
    const declared = new Map((readings?.contract?.columns ?? []).map((column) => [column.name, column]));
    return [
      partOfFields(object, 'columns', 'data', ['columns'], {
        filled: columns.length > 0, detail: message('value.items', { count: columns.length }),
        children: columns.map((name) => {
          const column = declared.get(name);
          const detail = columnDetail(column?.type, column?.required);
          return { id: `column:${name}`, name: literal(name), icon: 'data' as const, filled: true, ...(detail ? { detail } : {}) };
        }),
      }),
      partOfFields(object, 'rows', 'list', ['rowCount', 'rows', 'sampleRows']),
      partOfFields(object, 'contract', 'check', ['dataContract']),
      partOfFields(object, 'source', 'link', ['sourceUri', 'fileName']),
      partOfFields(object, 'description', 'text', ['summary', 'content']),
      ...connectedPart(object, board),
    ];
  },

  flow(input) {
    const { object } = input;
    const consumers = consumersOf(input);
    return boundedFlow([
      { id: 'source', label: sourceName(object), kind: 'participant', partId: 'source' },
      { id: object.id, label: objectName(object), kind: 'participant', objectId: object.id },
      ...consumers.map((other) => ({ id: other.id, label: objectName(other), kind: 'participant', objectId: other.id })),
    ], [
      // A stored row count is the file's own; rows on the card may be a sample of it.
      hop('source', object.id, 'data', measureOf(object.data.rowCount), message('flow.rows')),
      ...consumers.map((other) => hop(object.id, other.id, 'data', undefined, message('flow.feeds'))),
    ]);
  },

  checks(input) {
    const { readings } = input;
    const contract = readings?.contract;
    const declared = check('contract_declared', contract === undefined ? 'unknown' : contract ? 'pass' : 'fail', { partId: 'contract' });
    if (!contract || !readings?.violations) return [declared, check('contract_holds', 'unknown', { partId: 'contract' })];
    const columns = columnNames(input);
    return [
      declared,
      ...(readings.violations.length
        ? readings.violations.slice(0, MAX_CHILDREN).map((violation, index) => violationCheck(violation, index, columns))
        : [check('contract_holds', 'pass', { partId: 'contract' })]),
    ];
  },
};
