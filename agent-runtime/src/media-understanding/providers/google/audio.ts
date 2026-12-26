import { createGeminiMediaReader } from "./inline-data.js";

export const transcribeGeminiAudio = createGeminiMediaReader({
  defaultPrompt: "Transcribe the audio.",
  defaultMime: "audio/wav",
  httpErrorLabel: "Audio transcription failed",
  missingTextError: "Audio transcription response missing text",
});
