/** An OpenAI-wire SSE body that streams `text` and finishes — what a local Ollama answers at
 *  `/v1/chat/completions` through the cascade's one OpenAI-wire client (`provider-cascade.ts`). */
export function openAiWireSse(text: string): Response {
  const frames = [
    `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`,
    "data: [DONE]\n\n",
  ];
  return new Response(frames.join(""), { status: 200, headers: { "Content-Type": "text/event-stream" } });
}
