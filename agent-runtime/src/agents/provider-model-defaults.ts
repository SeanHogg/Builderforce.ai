import { currentAnthropicModelId } from "@builderforce/model-catalog";

export const DEFAULT_ANTHROPIC_MODEL = `anthropic/${currentAnthropicModelId("sonnet")}`;
export const OPENAI_DEFAULT_MODEL = "openai/gpt-6.2-sol";
export const GOOGLE_GEMINI_DEFAULT_MODEL = "google/gemini-4-hydrogen";
