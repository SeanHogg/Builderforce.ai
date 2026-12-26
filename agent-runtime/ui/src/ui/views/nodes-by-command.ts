export type NodeOption = {
  id: string;
  label: string;
};

/** Nodes that advertise at least one of `commands`, as select options sorted by label. */
export function listNodesSupporting(
  nodes: Array<Record<string, unknown>>,
  commands: readonly string[],
): NodeOption[] {
  const list: NodeOption[] = [];
  for (const node of nodes) {
    const advertised = Array.isArray(node.commands) ? node.commands : [];
    if (!advertised.some((command) => commands.includes(String(command)))) {
      continue;
    }
    const nodeId = typeof node.nodeId === "string" ? node.nodeId.trim() : "";
    if (!nodeId) {
      continue;
    }
    const displayName =
      typeof node.displayName === "string" && node.displayName.trim()
        ? node.displayName.trim()
        : nodeId;
    list.push({
      id: nodeId,
      label: displayName === nodeId ? nodeId : `${displayName} · ${nodeId}`,
    });
  }
  list.sort((a, b) => a.label.localeCompare(b.label));
  return list;
}
