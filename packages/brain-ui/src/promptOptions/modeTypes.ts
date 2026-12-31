/** What a host wires for the `/` menu's mode, its two settings and the actions on the conversation itself. */

/** One selectable conversation mode. `value` is the host's stable, non-translatable id. */
export interface PromptOptionsModeChoice {
  value: string;
  label: string;
  hint?: string;
  icon?: string;
}

/**
 * Conversation mode for this turn — on BuilderForce, Chat vs Work.
 *
 * It lives in the `/` menu rather than beside it for the same reason the model does:
 * a composer that grows one pill per setting is a composer nobody can use on a phone.
 * The trigger keeps naming the ARMED mode, so "can this turn dispatch real work?" is
 * still answerable without opening anything.
 */
export interface PromptOptionsMode {
  value: string;
  onChange: (value: string) => void;
  choices: PromptOptionsModeChoice[];
}

/** Persistent memory for this conversation, when the host has one to offer. */
export interface PromptOptionsMemory {
  enabled: boolean;
  onChange: (on: boolean) => void;
  /** What being on/off means here — shown under the label. */
  describe?: (on: boolean) => string;
  /** Why it cannot be used right now. Set ⇒ the row is inert and states the reason. */
  unavailableReason?: string;
}

/** Whether tool and canvas actions run without a separate approval prompt. */
export interface PromptOptionsAutoMode {
  enabled: boolean;
  onChange: (on: boolean) => void;
  /** What enabling this setting means on the current host. */
  description?: string;
}

/**
 * The two actions that act on the CONVERSATION rather than on the next turn:
 * consolidate it into a compact summary, or fork that summary into a new chat.
 * The host only supplies state + handlers.
 */
export interface PromptOptionsSession {
  /** The chat is long enough / idle enough for a summary to mean anything. */
  canConsolidate: boolean;
  consolidating?: boolean;
  forking?: boolean;
  onConsolidate: () => void;
  onFork: () => void;
}
