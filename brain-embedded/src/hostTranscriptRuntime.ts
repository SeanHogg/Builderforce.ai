/**
 * What a conversation reads from the provider's runtime when it has none: a host that stores the whole transcript itself
 * (`UseBrainConversationOptions.hostTranscript` - the Canvas, which also mounts bare in tests) needs a provider for nothing
 * it does. The persistence has no method at all, so anything that starts a chat-row turn through it fails plainly.
 */

import type { BrainPersistenceAdapter, BrainRuntime } from './config';
import type { BrainStreamFn } from './brainRunStore';

const noStream: BrainStreamFn = () => Promise.reject(new Error('This conversation has no Brain provider: its host stores the transcript and starts its own turns.'));

export const HOST_TRANSCRIPT_RUNTIME: BrainRuntime = {
  transport: { baseUrl: '', getToken: () => null },
  persistence: {} as BrainPersistenceAdapter,
  resolveSystemPrompt: () => '',
  stream: noStream,
};
