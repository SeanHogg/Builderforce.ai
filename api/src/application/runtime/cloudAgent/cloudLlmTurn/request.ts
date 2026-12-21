/** Outbound half of the cloud LLM turn. The adapter checks containment before calling it. */
import { openAiSamplingFields, type ModelRequest } from '@builderforce/agent-run';
import type { AgentExecParams } from '@builderforce/agent-tools';
import type { ChatMessage } from '../../../llm/LlmProxyService';
import { reasoningParamsForModel } from '../../../llm/reasoningCapability';
import { cloudReasoningExecParams } from '../../costLoop/runLevers';
import type { CloudModelPortArgs } from '../../cloudAdapterModel';

/** The fields the gateway routes by, from the request the model policy built. */
function routingFields(request: ModelRequest): Record<string, unknown> {
  return {
    ...(request.role ? { role: request.role } : {}),
    ...(request.tools && request.tools.length > 0 ? { tool_choice: request.toolChoice ?? 'auto' } : {}),
    ...(request.model ? { model: request.model, ...(request.strict ? { modelStrict: true } : {}) } : {}),
    ...(request.excludeModels && request.excludeModels.length > 0 ? { excludeModels: request.excludeModels } : {}),
  };
}

export function completeCloudTurn(
  a: Pick<CloudModelPortArgs, 'cost' | 'genParams' | 'env' | 'run' | 'execParams' | 'proxy'>,
  request: ModelRequest, messages: Record<string, unknown>[], roleName: string, runId: string, signal?: AbortSignal,
) {
  const tools = request.tools?.length ? request.tools : undefined;
  // The operator-configured cap outranks the role's (D5); a tool-less synthesis keeps the agent's own bound.
  const cap = a.cost.turnFields(a.genParams.maxTokens);
  return a.proxy.complete(
    {
      messages: messages as unknown as ChatMessage[],
      ...(tools ? { tools } : {}),
      ...routingFields(request),
      // The turn's sampling is the model policy's (the ONE role table, an operator's configured value outranking it): sent, never decided here.
      ...openAiSamplingFields(request.sampling),
      ...(cap.max_tokens != null ? cap : !tools && request.maxTokens != null ? { max_tokens: request.maxTokens } : {}),
      // Reasoning levers ride a hard pin only, so they never reach a cascade vendor that would 400 on an unknown key.
      ...(request.strict && request.model
        ? reasoningParamsForModel(request.model, cloudReasoningExecParams(a.env, a.run.tenantId, { ...a.execParams, ...request.reasoning } as AgentExecParams, roleName), {
            isFirstTurn: !request.messages.some((m) => m.role === 'assistant'),
          }) ?? {}
        : {}),
      useCase: 'task_execution',
      prompt_cache_key: runId,
    } as never,
    undefined,
    undefined,
    signal,
  );
}
