import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useUserPromptHistory } from '@seanhogg/builderforce-brain-ui';
import { AgentHostGateway } from '@/lib/agentHostGateway';
import { agentHosts, dispatchApi } from '@/lib/builderforceApi';
import { useFormat } from "@/i18n/useFormat";
import { statusColor, type StatusToneMap } from '@/lib/statusTone';
import { ChatInput } from '@/components/ChatInput';

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  sessionKey?: string;
  ts: number;
}

interface AgentHostChatContentProps {
  agentHostId: number;
  agentHostName?: string;
}

const cardStyle: React.CSSProperties = {
  background: 'var(--bg-base)',
  border: '1px solid var(--border-subtle)',
  borderRadius: 'var(--radius-lg)',
  padding: 16,
};

const STATUS_TONE: StatusToneMap<'connecting' | 'connected' | 'offline' | 'error'> = {
  connected: 'info',
  connecting: 'neutral',
  offline: 'neutral',
  error: 'danger',
};

export function AgentHostChatContent({ agentHostId, agentHostName }: AgentHostChatContentProps) {
  const fmt = useFormat();
  const t = useTranslations('agentHostChat');
  const hostName = agentHostName ?? t('fallbackName', { id: agentHostId });
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const promptHistory = useUserPromptHistory(messages);
  const [input, setInput] = useState('');
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'offline' | 'error'>('connecting');
  const [sending, setSending] = useState(false);
  const gatewayRef = useRef<AgentHostGateway | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const url = agentHosts.wsUrl(agentHostId);
    setConnStatus('connecting');

    // The gateway owns reconnecting (shared backoff + hidden-tab policy), so a dead
    // relay is not retried on a fixed timer from every open chat.
    const gateway = new AgentHostGateway({
      url,
      reconnect: true,
      onEvent: (ev) => {
        if (ev.type === 'connected') {
          setConnStatus('connected');
        } else if (ev.type === 'disconnected') {
          setConnStatus('offline');
        } else if (ev.type === 'reconnecting') {
          setConnStatus('connecting');
        } else if (ev.type === 'agent_host_offline') {
          setConnStatus('offline');
        } else if (ev.type === 'agent_host_online') {
          setConnStatus('connected');
        } else if (ev.type === 'message') {
          const data = ev.data as Record<string, unknown>;
          if (data?.type === 'chat.message') {
            const msg = data as {
              type: string;
              role?: string;
              content?: string;
              sessionKey?: string;
            };
            if (msg.content) {
              setMessages((prev) => [
                ...prev,
                {
                  id: `${Date.now()}-${Math.random()}`,
                  role: (msg.role as ChatEntry['role']) ?? 'assistant',
                  content: msg.content!,
                  sessionKey: msg.sessionKey,
                  ts: Date.now(),
                },
              ]);
              scrollToBottom();
            }
          }
        }
      },
    });

    gatewayRef.current = gateway;
    return () => {
      gateway.destroy();
      gatewayRef.current = null;
    };
  }, [agentHostId, scrollToBottom]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    const entry: ChatEntry = {
      id: `${Date.now()}-user`,
      role: 'user',
      content: text,
      ts: Date.now(),
    };
    setMessages((prev) => [...prev, entry]);
    setInput('');
    scrollToBottom();
    try {
      // Try sending via WS first; fall back to HTTP dispatch
      const sent = gatewayRef.current?.send({ type: 'chat.message', role: 'user', content: text });
      if (!sent) {
        await dispatchApi.send(agentHostId, { type: 'chat.message', role: 'user', content: text });
      }
    } catch {
      // Non-fatal; message is already shown optimistically
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 0, minHeight: 0 }}>
      {/* Status bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 0 12px',
          borderBottom: '1px solid var(--border-subtle)',
          marginBottom: 12,
          flexShrink: 0,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: statusColor(STATUS_TONE, connStatus, 'solid'),
            flexShrink: 0,
          }}
        />
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {connStatus === 'connected'
            ? t('connectedTo', { name: hostName })
            : connStatus === 'connecting'
              ? t('connecting')
              : connStatus === 'offline'
                ? t('offline')
                : t('error')}
        </span>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            style={{
              marginLeft: 'auto',
              fontSize: 11,
              color: 'var(--text-muted)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {t('clear')}
          </button>
        )}
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        {messages.length === 0 && (
          <div style={{ ...cardStyle, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            {connStatus === 'connected' ? t('emptyConnected') : t('emptyWaiting')}
          </div>
        )}
        {messages.map((msg) => (
          <div
            key={msg.id}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                maxWidth: '85%',
                padding: '10px 14px',
                borderRadius: 'var(--radius-lg)',
                fontSize: 13,
                lineHeight: 1.55,
                background:
                  msg.role === 'user'
                    ? 'var(--surface-coral-soft, rgba(244,114,94,0.15))'
                    : msg.role === 'system'
                      ? 'var(--bg-elevated)'
                      : 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {msg.content}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3, paddingInline: 4 }}>
              {msg.role === 'user' ? t('you') : hostName} ·{' '}
              {fmt.time(msg.ts)}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input — the shared composer. A dispatch in flight never greys it out;
          `handleSend` holds a second turn until the first has gone. */}
      <div style={{ flexShrink: 0, paddingTop: 12, marginTop: 12 }}>
        <ChatInput
          historyEntries={promptHistory}
          value={input}
          onChange={setInput}
          onSubmit={() => { void handleSend(); }}
          submitOnEnter
          placeholder={connStatus === 'connected' ? t('placeholder', { name: hostName }) : t('placeholderWaiting')}
          submitLabel={t('send')}
          disabled={connStatus !== 'connected'}
        />
      </div>
    </div>
  );
}
