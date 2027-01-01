/** The canvas graph as the object anatomy reads it, and the spec vocabularies as it names their fields. */
import '@/lib/specObjectSets';
import {
  anatomyValueText, renameLegacyKind,
  type AnatomyBoard, type AnatomyDescriber, type AnatomyObject, type AnatomyText, type AnatomyTextValue,
} from '@builderforce/creation-canvas-contract';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { makeSpecDeriveBoard, specFieldValue, specObjectNamespace, specObjectSpec, type SpecDeriveBoard } from '@/lib/specObjects';
import { isSpecVerdict, isSpecVerdictResult, type SpecVerdict, type SpecVerdictResult, type SpecVerdictValue } from '@/lib/specVerdict';

/** The part of a board an anatomy needs. The canvas holds exactly this. */
export interface CanvasGraph {
  readonly nodes: readonly CanvasObject[];
  readonly edges: readonly Edge[];
}

const toObject = (node: CanvasObject): AnatomyObject =>
  ({ id: node.id, kind: renameLegacyKind(node.data.kind), title: String(node.data.title ?? ''), data: node.data });

export const anatomyBoardOf = ({ nodes, edges }: CanvasGraph): AnatomyBoard => ({
  objects: nodes.map(toObject),
  connections: edges.map((edge) => ({
    fromId: edge.source, toId: edge.target,
    kind: typeof edge.data?.connectionKind === 'string' ? edge.data.connectionKind : 'reference',
    ...(typeof edge.label === 'string' && edge.label ? { label: edge.label } : {}),
  })),
});

/**
 * A spec verdict in the anatomy's terms. The rules are `formatSpecVerdict`'s: a key lives under the vocabulary that wrote it, and a
 * nested verdict inherits its parent's vocabulary.
 */
export function verdictText(value: SpecVerdictResult, namespace: string): AnatomyText {
  const sentence = (verdict: SpecVerdict, inherited: string): AnatomyText => {
    const own = verdict.namespace ?? inherited;
    return {
      key: `${own}.verdict.${verdict.key}`,
      ...(verdict.values ? { values: Object.fromEntries(Object.entries(verdict.values).map(([name, raw]) => [name, part(raw, own)])) } : {}),
    };
  };
  const part = (raw: SpecVerdictValue, inherited: string): AnatomyTextValue => {
    if (typeof raw === 'string' || typeof raw === 'number') return raw;
    if (isSpecVerdict(raw)) return sentence(raw, inherited);
    return { join: 'items', list: raw.map((entry) => (typeof entry === 'string' ? { literal: entry } : sentence(entry, inherited))) };
  };
  return isSpecVerdict(value) ? sentence(value, namespace) : { join: 'sentences', list: value.map((entry) => sentence(entry, namespace)) };
}

/** Names a spec field by its own label, and words the values its vocabulary computes. A kind with no spec gets neither. */
export function specDescriber(board: AnatomyBoard): AnatomyDescriber {
  // Indexed on first use: most kinds never ask the board anything.
  let index: SpecDeriveBoard | undefined;
  const deriveBoard = () => (index ??= makeSpecDeriveBoard(board.objects.map(({ data }) => data)));
  const fieldOf = (kind: string, name: string) => specObjectSpec(kind)?.fields.find((field) => field.name === name);

  return {
    label(kind, name) {
      const field = fieldOf(kind, name);
      const namespace = specObjectNamespace(kind);
      return field && namespace ? { key: `${namespace}.field.${field.label}` } : undefined;
    },
    value(object, name) {
      const field = fieldOf(object.kind, name);
      const namespace = specObjectNamespace(object.kind);
      // Never worded, whatever it computes: the anatomy leaves a restricted field out, and this does not offer it back.
      if (!field || !namespace || field.restricted) return undefined;
      const value = specFieldValue(field, { ...object.data }, deriveBoard());
      if (isSpecVerdictResult(value)) return verdictText(value, namespace);
      return field.derive && value !== undefined && value !== null ? anatomyValueText(value) : undefined;
    },
  };
}
