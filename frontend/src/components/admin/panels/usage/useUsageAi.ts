import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type LlmUsageStats } from '@/lib/adminApi';
import { llmChat } from '@/lib/builderforceApi';
import { defaultModelFor } from '@builderforce/model-catalog';
import { useCopyToClipboard } from '@/lib/useCopyToClipboard';
import { useFormat } from '@/i18n/useFormat';
import { USAGE_AI_SYSTEM_PROMPT } from './usageAiSystemPrompt';
import { buildUsageAiSummary, buildUsageAiUserPrompt } from './usageAiSummary';

/**
 * State + actions behind the Usage tab's "AI Analyze" button: ships the window's
 * usage data to the gateway and holds the returned Claude Code prompt, the
 * in-flight / error state, and the copy-to-clipboard confirmation.
 */
export function useUsageAi(usage: LlmUsageStats | null) {
  const t = useTranslations('admin');
  const fmt = useFormat();
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // 2000ms confirmation (the hook's default), owned by the shared hook.
  const copyState = useCopyToClipboard();

  const analyze = async () => {
    if (!usage) return;
    setLoading(true);
    setError('');
    // No copy-state reset here: the shared hook clears its own `copied` flag on a timer.
    try {
      const health = await adminApi.health();
      const summary = buildUsageAiSummary(usage, health);
      const { content } = await llmChat(
        [
          { role: 'system', content: USAGE_AI_SYSTEM_PROMPT },
          { role: 'user', content: buildUsageAiUserPrompt(summary) },
        ],
        // Anthropic Sonnet for this admin button — best instruction-following
        // for the 8 hard rules in the system prompt. Small models drifted
        // (uniform-failover signal, no-op reorders, wrong file attribution).
        { temperature: 0.1, maxTokens: 2048, model: defaultModelFor('adminPromptWriter') },
      );
      setPrompt(content);
    } catch (e) {
      const err = e as Error & { code?: string; used?: number; limit?: number; resetsAt?: string };
      // Tailored copy when the gateway returns a plan-limit refusal (a 402 `PlanLimitError`).
      // The daily token guard is most common in admin tools — show the numbers from the
      // refusal rather than swallowing them as a bare error.
      if (err.code === 'daily_token_limit_reached') {
        const resetMs = err.resetsAt ? new Date(err.resetsAt).getTime() - Date.now() : NaN;
        const hours = Number.isFinite(resetMs) && resetMs > 0 ? Math.ceil(resetMs / 3_600_000) : null;
        setError(
          t('usage.dailyTokenLimit', {
            used: fmt.number(err.used) ?? '?',
            limit: fmt.number(err.limit) ?? '?',
          }) +
          (hours != null ? t('usage.dailyTokenLimitReset', { hours }) : ''),
        );
      } else {
        setError(err.message || String(e));
      }
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!prompt) return;
    // The shared write reports failure as `false`, so the user gets a localized message.
    if (!await copyState.copy(prompt)) setError(t('common.copyFailed'));
  };

  return { prompt, loading, error, copied: copyState.copied, analyze, copy };
}
