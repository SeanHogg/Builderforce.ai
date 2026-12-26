import os from "node:os";
import type { ProjectContext } from "../builderforce/types.js";

export type RelayMachineProfile = {
  machineName?: string;
  machineIp?: string;
  rootInstallDirectory?: string;
  workspaceDirectory?: string;
  gatewayPort?: number;
  relayPort?: number;
  tunnelUrl?: string;
  tunnelStatus?: string;
  networkMetadata?: Record<string, unknown>;
};

/** The host as the server describes it. A profile field it has no value for is `null`. */
type AssignedHost = {
  tenantId?: unknown;
  machineProfile?: { [K in keyof RelayMachineProfile]?: RelayMachineProfile[K] | null } | null;
};

export type AssignmentContextResponse = {
  agentHost?: AssignedHost;
  /** The field's earlier name. */
  agentNode?: AssignedHost;
  primaryProject?: {
    id?: number;
    key?: string;
    name?: string;
    rootWorkingDirectory?: string | null;
    directoryPath?: string | null;
    contextHints?: {
      manifestFiles?: string[];
      prdFiles?: string[];
      taskFiles?: string[];
      memoryFiles?: string[];
    };
  } | null;
  syncedAt?: string;
};

/** A workspace id as the context file or the server spells it: a whole number, quoted or not. */
export function tenantIdOf(value: unknown): number | undefined {
  const id = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return typeof id === "number" && Number.isSafeInteger(id) && id >= 0 ? id : undefined;
}

const assignedHost = (response: AssignmentContextResponse): AssignedHost | undefined => response.agentHost ?? response.agentNode;

/** The workspace the host belongs to, as the server resolved it from the host's own key. */
export function assignedTenantId(response: AssignmentContextResponse): number | undefined {
  return tenantIdOf(assignedHost(response)?.tenantId);
}

/** `profile` without the fields it has no value for, so merging it never erases one that has. */
function known(profile: AssignedHost["machineProfile"]): RelayMachineProfile {
  return Object.fromEntries(Object.entries(profile ?? {}).filter(([, value]) => value !== undefined && value !== null));
}

export function detectPrimaryMachineIp(): string | undefined {
  const all = os.networkInterfaces();
  for (const addresses of Object.values(all)) {
    if (!addresses) {
      continue;
    }
    for (const addr of addresses) {
      if (addr.family === "IPv4" && !addr.internal) {
        return addr.address;
      }
    }
  }
  return undefined;
}

export function buildLocalMachineProfile(params: {
  workspaceDirectory?: string;
  rootInstallDirectory?: string;
  gatewayPort?: number;
  relayPort?: number;
  tunnelUrl?: string;
  tunnelStatus?: string;
}): RelayMachineProfile {
  return {
    machineName: os.hostname(),
    machineIp: detectPrimaryMachineIp(),
    rootInstallDirectory: params.rootInstallDirectory,
    workspaceDirectory: params.workspaceDirectory,
    gatewayPort: params.gatewayPort,
    relayPort: params.relayPort,
    tunnelUrl: params.tunnelUrl,
    tunnelStatus: params.tunnelStatus,
    networkMetadata: {
      platform: process.platform,
      release: os.release(),
    },
  };
}

/**
 * Whether what is linked as host `linkedId` is host `agentNodeId`, whose key the server just answered. A
 * gateway keeps running as the host it started as while `builderforce connect` links the machine to another one,
 * so nothing the server says of the first may be recorded for the second.
 */
export function isSameHost(linkedId: string | number | null | undefined, agentNodeId: string): boolean {
  return linkedId != null && String(linkedId) === agentNodeId;
}

export function mergeBuilderforceContext(params: {
  existing: ProjectContext["builderforce"] | undefined;
  assignmentContext: AssignmentContextResponse;
  fallback: { instanceId: string; url: string };
  machineProfile: RelayMachineProfile;
}): NonNullable<ProjectContext["builderforce"]> {
  const existing = params.existing ?? { instanceId: params.fallback.instanceId };
  const primary = params.assignmentContext.primaryProject;
  // The server's answer wins: it is resolved from the key in use, and the file's may predate a relink.
  const tenantId = assignedTenantId(params.assignmentContext) ?? tenantIdOf(existing.tenantId);

  return {
    ...existing,
    instanceId: existing.instanceId || params.fallback.instanceId,
    url: existing.url ?? params.fallback.url,
    ...(primary?.id != null ? { projectId: String(primary.id) } : {}),
    ...(tenantId !== undefined ? { tenantId } : {}),
    machineProfile: {
      ...existing.machineProfile,
      // The server only repeats what this host last reported, so every field the host reads now wins over
      // it. A field it did not read leaves what is known, except the tunnel: none now means it is gone.
      ...known(assignedHost(params.assignmentContext)?.machineProfile),
      ...Object.fromEntries(
        Object.entries(params.machineProfile).filter(([key, value]) => value !== undefined || key === "tunnelUrl" || key === "tunnelStatus"),
      ),
    },
    assignmentContext: {
      syncedAt: params.assignmentContext.syncedAt ?? new Date().toISOString(),
      project: primary
        ? {
            id: primary.id != null ? String(primary.id) : undefined,
            key: primary.key,
            name: primary.name,
            rootWorkingDirectory: primary.rootWorkingDirectory ?? undefined,
            directoryPath: primary.directoryPath ?? undefined,
          }
        : undefined,
      contextHints: {
        manifestFiles: primary?.contextHints?.manifestFiles ?? [],
        prdFiles: primary?.contextHints?.prdFiles ?? [],
        taskFiles: primary?.contextHints?.taskFiles ?? [],
        memoryFiles: primary?.contextHints?.memoryFiles ?? [],
      },
    },
  };
}
