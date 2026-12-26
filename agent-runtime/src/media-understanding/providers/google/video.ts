import { createGeminiMediaReader } from "./inline-data.js";

export const describeGeminiVideo = createGeminiMediaReader({
  defaultPrompt: "Describe the video.",
  defaultMime: "video/mp4",
  httpErrorLabel: "Video description failed",
  missingTextError: "Video description response missing text",
});
