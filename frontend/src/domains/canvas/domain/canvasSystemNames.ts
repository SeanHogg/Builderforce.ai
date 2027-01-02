/** The name of a System when objects of the open board are deleted. */
import { SYSTEM_NAME_FIELD, systemNameOn, systemNamesAfterDelete } from '@builderforce/creation-canvas-contract';
import type { Edge } from './boardGraph';
import type { CanvasObject } from './canvasObject';

/**
 * `nodes` without the deleted ones. A System whose name was on one of them keeps it, on an object that is left and that nobody else holds,
 * so the delete and the name are one change and one undo takes back both. `edges`: the connections as they were before the delete.
 */
export function withoutDeletedNodes<N extends Pick<CanvasObject, 'id' | 'data'>>(nodes: readonly N[], edges: readonly Pick<Edge, 'source' | 'target'>[], deleted: ReadonlySet<string>, held?: ReadonlySet<string>): N[] {
  const data = new Map(nodes.map((node) => [node.id, node.data]));
  const handed = systemNamesAfterDelete({
    ids: [...data.keys()], links: edges.map(({ source, target }) => ({ from: source, to: target })), nameOf: (id) => systemNameOn(data.get(id)),
  }, deleted, held);
  return nodes.flatMap((node) => {
    if (deleted.has(node.id)) return [];
    const name = handed.get(node.id);
    return [name === undefined ? node : { ...node, data: { ...node.data, [SYSTEM_NAME_FIELD]: name } }];
  });
}
