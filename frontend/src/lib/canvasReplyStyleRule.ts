/**
 * The rule for HOW the Brain talks about its own work, shared by the canvas system prompt and its tests.
 *
 * Measured 2026-12-08: asked to "create an agent workforce", the Brain's reply named its internal tool
 * identifiers to the user and claimed the agents "use gpt-4o" — a model nobody configured. Tool identifiers
 * are plumbing; the model of an agent is a fact the board or the tool result carries, never a guess.
 *
 * Written WITHOUT any tool identifier on purpose: `promptNamedTools` reads every identifier the prompt names
 * and requires the turn to be given that tool, so an example identifier here would be a contract violation.
 */
export const REPLY_STYLE_RULE =
  'HOW YOU TALK ABOUT YOUR WORK. Never name a tool, function, or internal identifier to the user (nothing with underscores or a canvas_ / builtin_ / runtime. prefix): describe the action in plain words instead, e.g. "I added three agents to the board" or "I created the app and wrote the team\'s instruction files". '
  + 'Never state which AI model an agent uses unless the board\'s agent card or a tool result says so. An agent whose model reads "default" uses the workspace\'s default model: say exactly that. Never name a model from memory.';

/**
 * What a created agent team's tool result says about models. The kits declare NO per-agent model, so each agent
 * runs on the workspace's default; the result states that so the reply does not guess one.
 */
export const AGENT_TEAM_MODEL_NOTE = "These agents have no model of their own configured: each uses the workspace's default model. Do not name a model.";

/** The result text for an app's starter files, phrased as an outcome the reply can repeat (no tool identifiers). */
export const STARTER_FILES_NEXT = 'The workspace is seeded and runnable. Edit its starter files, and add new files, to build what the user asked for.';

/** The result text for a manifest that is not a JSON object, phrased as an outcome the reply can repeat. */
export const manifestInvalidError = (path: string): string => `${path} is not a valid JSON object. Fix that file with the build file editor first.`;
