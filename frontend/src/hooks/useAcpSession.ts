import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PermissionOptionKind,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionInfo,
  SessionModeState,
  SessionUpdate,
  ToolCallStatus,
} from '@agentclientprotocol/sdk';
import {
  AcpRelayClient,
  AcpRelayDisconnectedError,
  type AcpRelayConnectionState,
} from '@/lib/acpRelayClient';
import { useConfirmShellCommand } from '@/hooks/useConfirmShellCommand';
import { useEffectEvent } from '@/hooks/useEffectEvent';

export type AcpTranscriptEntry =
  | { kind: 'user' | 'agent' | 'thought'; text: string }
  | { kind: 'tool'; toolCallId: string; title: string; status: ToolCallStatus };

const CHUNK_KIND = {
  user_message_chunk: 'user',
  agent_message_chunk: 'agent',
  agent_thought_chunk: 'thought',
} as const;

const APPROVE_KIND: PermissionOptionKind = 'allow_once';
const DENY_KIND: PermissionOptionKind = 'reject_once';

/**
 * Fold one ACP session update into the transcript. Consecutive chunks of the same kind
 * extend the last entry (the agent streams deltas); tool updates patch their call in place.
 */
export function applySessionUpdate(entries: AcpTranscriptEntry[], update: SessionUpdate): AcpTranscriptEntry[] {
  switch (update.sessionUpdate) {
    case 'user_message_chunk':
    case 'agent_message_chunk':
    case 'agent_thought_chunk': {
      if (update.content.type !== 'text') return entries;
      const kind = CHUNK_KIND[update.sessionUpdate];
      const last = entries[entries.length - 1];
      if (last && last.kind === kind) {
        return [...entries.slice(0, -1), { kind, text: last.text + update.content.text }];
      }
      return [...entries, { kind, text: update.content.text }];
    }
    case 'tool_call':
      return [
        ...entries,
        { kind: 'tool', toolCallId: update.toolCallId, title: update.title, status: update.status ?? 'pending' },
      ];
    case 'tool_call_update':
      return entries.map((entry) =>
        entry.kind === 'tool' && entry.toolCallId === update.toolCallId
          ? { ...entry, title: update.title ?? entry.title, status: update.status ?? entry.status }
          : entry,
      );
    default:
      return entries;
  }
}

/** The approve/deny answer for a permission request, using the host's own option ids. */
export function permissionOutcome(request: RequestPermissionRequest, approved: boolean): RequestPermissionResponse {
  const wanted = approved ? APPROVE_KIND : DENY_KIND;
  const option = request.options.find((candidate) => candidate.kind === wanted);
  return option
    ? { outcome: { outcome: 'selected', optionId: option.optionId } }
    : { outcome: { outcome: 'cancelled' } };
}

function permissionPrompt(request: RequestPermissionRequest): string {
  const raw = request.toolCall.rawInput as { command?: unknown } | null | undefined;
  return typeof raw?.command === 'string' ? raw.command : request.toolCall.title ?? request.toolCall.toolCallId;
}

/**
 * View state for one ACP session on an agent host, spoken over the host relay. Gated tools
 * are approved through the shared shell-command confirm, the same one other surfaces use.
 * `error` holds the last failed call for the caller to show via `useErrorMessage`; a lost
 * relay is not an error here — it is reported by `connection`.
 */
export function useAcpSession(agentHostId: number) {
  const confirmShellCommand = useConfirmShellCommand();
  const answerPermission = useEffectEvent(async (request: RequestPermissionRequest) =>
    permissionOutcome(request, await confirmShellCommand(permissionPrompt(request))),
  );
  const clientRef = useRef<AcpRelayClient | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const [connection, setConnection] = useState<AcpRelayConnectionState>('connecting');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [modes, setModes] = useState<SessionModeState | null>(null);
  const [transcript, setTranscript] = useState<AcpTranscriptEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const client = new AcpRelayClient({
      agentHostId,
      onConnectionChange: setConnection,
      onSessionUpdate: ({ sessionId: id, update }) => {
        if (id !== sessionIdRef.current) return;
        if (update.sessionUpdate === 'current_mode_update') {
          setModes((prev) => (prev ? { ...prev, currentModeId: update.currentModeId } : prev));
          return;
        }
        setTranscript((prev) => applySessionUpdate(prev, update));
      },
      onPermission: answerPermission,
    });
    clientRef.current = client;
    return () => {
      client.destroy();
      clientRef.current = null;
      // The next host starts from `connecting` again; the first mount already does.
      setConnection('connecting');
    };
  }, [agentHostId]);

  /** Run one client call, recording a failure unless it is the relay dropping. */
  const run = useCallback(async <T,>(fn: (client: AcpRelayClient) => Promise<T>): Promise<T | undefined> => {
    const client = clientRef.current;
    if (!client) return undefined;
    setError(null);
    try {
      return await fn(client);
    } catch (e) {
      if (!(e instanceof AcpRelayDisconnectedError)) setError(e);
      return undefined;
    }
  }, []);

  const newSession = useCallback(async () => {
    const res = await run((client) => client.newSession());
    if (!res) return;
    sessionIdRef.current = res.sessionId;
    setSessionId(res.sessionId);
    setModes(res.modes ?? null);
    setTranscript([]);
  }, [run]);

  const loadSession = useCallback(async (id: string) => {
    // Switch first so updates the host sends for `id` while loading are not filtered out.
    const previous = sessionIdRef.current;
    sessionIdRef.current = id;
    setTranscript([]);
    const res = await run((client) => client.loadSession(id));
    if (!res) {
      sessionIdRef.current = previous;
      return;
    }
    setSessionId(id);
    setModes(res.modes ?? null);
  }, [run]);

  const listSessions = useCallback(async (): Promise<SessionInfo[]> => {
    const res = await run((client) => client.listSessions());
    return res?.sessions ?? [];
  }, [run]);

  const sendPrompt = useCallback(async (text: string) => {
    const id = sessionIdRef.current;
    const trimmed = text.trim();
    if (!id || !trimmed) return;
    setTranscript((prev) => [...prev, { kind: 'user', text: trimmed }]);
    setBusy(true);
    try {
      await run((client) => client.prompt(id, trimmed));
    } finally {
      setBusy(false);
    }
  }, [run]);

  const cancel = useCallback(async () => {
    const id = sessionIdRef.current;
    if (id) await run((client) => client.cancel(id));
  }, [run]);

  const setMode = useCallback(async (modeId: string) => {
    const id = sessionIdRef.current;
    if (id) await run((client) => client.setMode(id, modeId));
  }, [run]);

  const setModel = useCallback(async (modelId: string) => {
    const id = sessionIdRef.current;
    if (id) await run((client) => client.setModel(id, modelId));
  }, [run]);

  return {
    connection,
    sessionId,
    modes,
    transcript,
    busy,
    error,
    newSession,
    loadSession,
    listSessions,
    sendPrompt,
    cancel,
    setMode,
    setModel,
  };
}
