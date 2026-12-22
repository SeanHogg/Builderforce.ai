/**
 * DEFAULT MODELS BY PURPOSE — the one place a host-level "use this model when nothing
 * else was chosen" id is spelled.
 *
 * Application and presentation code (the Worker, the browser) never carries a model id
 * literal: it asks for a ROLE here. Changing which model a role uses is therefore a
 * one-line edit in the catalog package, not a grep across both trees (signal G15,
 * `scripts/code-signals.json`).
 *
 * Ids are gateway ids (`<vendor>/<model>`), the form the `/llm/v1/chat/completions`
 * route and the OpenRouter catalog accept. Pure and I/O-free.
 */

import { ANTHROPIC_RELEASES } from './anthropic.js';

export const DEFAULT_MODELS = {
  /** A browser-runtime agent whose assignment did not pin a model: small, fast, cheap. */
  browserAgent: `anthropic/claude-haiku-${ANTHROPIC_RELEASES.haiku[0]}`,
  /** A plain `llmChat` call that names no model: a cheap general-purpose chat model. */
  chat: 'openai/gpt-4o-mini',
  /** The admin "write me a Claude Code prompt" button: strong instruction-following. */
  adminPromptWriter: `anthropic/claude-sonnet-${ANTHROPIC_RELEASES.sonnet[0]}`,
} as const;

export type DefaultModelRole = keyof typeof DEFAULT_MODELS;

/** The gateway model id a role uses when nothing else was chosen. */
export function defaultModelFor(role: DefaultModelRole): string {
  return DEFAULT_MODELS[role];
}
