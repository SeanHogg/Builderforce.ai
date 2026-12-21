/** Paired avg@3 and common-task efficiency, per https://huggingface.co/harness-hub/Qwen4-35B-A3B-pi-adapted */
const efforts = ["low", "high", "xhigh"] as const;
type Effort = typeof efforts[number];
type Example = { prompt: string; expected: string; runId?: string };
type Attempt = { solved: boolean; outputTokens: number; toolCalls: number };
type TrialRequest = { model: string; effort: Effort; seed: number; prompt: string };
type Runner = (request: TrialRequest, expected: string) => Promise<Attempt>;

function rows(jsonl: string): Record<string, unknown>[] {
  const lines = jsonl.split("\n").filter(line => line.trim());
  if (!lines.length) throw new Error("Empty trial input");
  return lines.map((line, i) => {
    try {
      const value = JSON.parse(line);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch { /* Avoid printing potentially sensitive JSON. */ }
    throw new Error(`Invalid JSONL row ${i + 1}`);
  });
}

function example(row: Record<string, unknown>): Example {
  const { instruction, input, output, runId } = row;
  const ide = instruction !== undefined;
  const text = ide ? instruction : row.prompt;
  const expected = ide ? output : row.completion;
  if (typeof text !== "string" || !text.trim() || typeof expected !== "string" || !expected.trim()
    || (input != null && typeof input !== "string")
    || (runId != null && (typeof runId !== "string" || !runId.trim()))) {
    throw new Error("Expected SFT prompt/completion or IDE instruction/input/output");
  }
  const prompt = ide && input ? `${text}\nContext: ${input}` : text;
  return { prompt, expected, runId: typeof runId === "string" ? runId.trim() : undefined };
}

const key = (prompt: string) => prompt.trim().replace(/\s+/g, " ");

export function heldOut(training: string, evaluation: string): Example[] {
  const seen = new Set<string>();
  const runs = new Set<string>();
  for (const row of rows(training)) {
    const { prompt, runId } = example(row);
    seen.add(key(prompt));
    if (runId) runs.add(runId);
  }
  return rows(evaluation).map(row => {
    const task = example(row);
    const id = key(task.prompt);
    if (seen.has(id) || (task.runId && runs.has(task.runId))) throw new Error("Overlapping prompt or run");
    seen.add(id);
    if (task.runId) runs.add(task.runId);
    return task;
  });
}

function checked(a: Attempt): Attempt {
  if (typeof a.solved !== "boolean" || !Number.isSafeInteger(a.outputTokens) || a.outputTokens < 0
    || !Number.isSafeInteger(a.toolCalls) || a.toolCalls < 0) throw new Error("Invalid trial metrics");
  return a;
}

/** Import actual harness verdicts without rerunning tools or executing dataset code. */
export function gradedRunner(jsonl: string): Runner {
  const records = new Map<string, Attempt>();
  const id = (r: TrialRequest) => JSON.stringify([r.model, r.effort, r.seed, r.prompt]);
  for (const row of rows(jsonl)) {
    const k = id(row as TrialRequest);
    if (records.has(k)) throw new Error("Duplicate graded attempt");
    records.set(k, checked(row as Attempt));
  }
  return async request => {
    const attempt = records.get(id(request));
    if (!attempt) throw new Error("Missing graded attempt");
    return attempt;
  };
}

/** Single-turn reference screen only. Never send the reference answer to inference. */
export function referenceRunner(endpoint: string, send = fetch): Runner {
  return async ({ model, effort, seed, prompt }, expected) => {
    const response = await send(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(300_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model, seed, temperature: 1, max_tokens: 8192,
        messages: [{ role: "user", content: prompt }],
        chat_template_kwargs: { enable_thinking: true, reasoning_effort: effort },
      }),
    });
    if (!response.ok) throw new Error(`Inference HTTP ${response.status}`);
    const data = await response.json();
    const choice = data?.choices?.[0];
    if (data?.model !== model || !["stop", "length"].includes(choice?.finish_reason)
      || typeof choice.message?.content !== "string") throw new Error("Unexpected model or inference result");
    return checked({
      solved: choice.finish_reason === "stop" && choice.message.content.trim() === expected.trim(),
      outputTokens: data.usage?.completion_tokens, toolCalls: 0,
    });
  };
}

function summarize(all: Attempt[], shared: Attempt[]) {
  const mean = (field: "outputTokens" | "toolCalls") => shared.length
    ? shared.reduce((total, row) => total + row[field], 0) / shared.length : null;
  return {
    avgAt3: all.filter(a => a.solved).length / all.length,
    totalOutputTokens: all.reduce((total, a) => total + a.outputTokens, 0),
    sharedSuccesses: shared.length,
    tokensPerSharedSuccess: mean("outputTokens"), callsPerSharedSuccess: mean("toolCalls"),
  };
}

export async function compareAdapters(tasks: Example[], current: string, candidate: string, run: Runner) {
  if (!tasks.length || !current?.trim() || !candidate?.trim() || current.trim() === candidate.trim()) {
    throw new Error("Provide held-out tasks and two distinct served model IDs");
  }
  const results = [];
  for (const effort of efforts) {
    const baseline: Attempt[] = [], trial: Attempt[] = [];
    const sharedBase: Attempt[] = [], sharedTrial: Attempt[] = [];
    let sharedTasks = 0;
    for (const { prompt, expected } of tasks) {
      const a: Attempt[] = [], b: Attempt[] = [];
      for (const seed of [1, 2, 3]) {
        const request = { prompt, effort, seed };
        a.push(await run({ ...request, model: current }, expected));
        b.push(await run({ ...request, model: candidate }, expected));
      }
      baseline.push(...a);
      trial.push(...b);
      const wins = a.filter(r => r.solved), otherWins = b.filter(r => r.solved);
      if (wins.length && otherWins.length) {
        sharedTasks++;
        sharedBase.push(...wins);
        sharedTrial.push(...otherWins);
      }
    }
    const base = summarize(baseline, sharedBase), challenger = summarize(trial, sharedTrial);
    results.push({ effort, sharedTasks, current: base, candidate: challenger,
      deltaPercentagePoints: 100 * (challenger.avgAt3 - base.avgAt3) });
  }
  return { current, candidate, tasks: tasks.length, results };
}
