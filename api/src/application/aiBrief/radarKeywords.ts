/**
 * The Daily AI Brief rule tables - DATA, not code. `assessByRules` and `composeIssue` read these and branch
 * on nothing here; a new term, benchmark or template is a row.
 *
 * Content (the templates) is English by design: it is brief CONTENT, like the feed text it sits beside.
 */
import { GENERAL_CATEGORY, type RadarCategory, type TopicalCategory } from '@builderforce/ai-brief-contract';

export interface WeightedTerm {
  /** Matched case-insensitively on word boundaries, over the title and the summary. */
  term: string;
  weight: number;
}

const terms = (weight: number, ...list: string[]): WeightedTerm[] => list.map((term) => ({ term, weight }));

/** The operator's radar table. Title hits count double (see `TITLE_WEIGHT`). */
export const RADAR_KEYWORDS: Readonly<Record<RadarCategory, readonly WeightedTerm[]>> = {
  'llm-innovation': [
    ...terms(3, 'small language models', 'small language model', 'mixture of experts', 'MoE', 'ternary'),
    ...terms(2, 'quantization', 'distillation'),
  ],
  'local-inference': [
    ...terms(3, 'CPU inference', 'WebGPU', 'speculative decoding', 'on-device', 'llama.cpp', 'GGUF'),
    ...terms(2, 'WASM', 'SIMD'),
  ],
  'agentic-ai': [
    ...terms(3, 'autonomous agent', 'autonomous agents', 'agent factory', 'recursive agents', 'multi-agent', 'MCP', 'A2A'),
    ...terms(3, 'LLM agents', 'LLM agent', 'coding agents', 'coding agent'),
    ...terms(3, 'tool retrieval', 'tool discovery', 'tool selection', 'tool calling', 'function calling'),
    ...terms(2, 'orchestration', 'tool use'),
    ...terms(2, 'prompt optimization', 'prompt optimizer', 'prompt optimizers'),
  ],
  'ai-memory': [
    ...terms(3, 'persistent memory', 'knowledge pack', 'context compression'),
    ...terms(2, 'RAG', 'retrieval', 'long context'),
  ],
  'ai-training': [
    ...terms(3, 'LoRA', 'QLoRA', 'RLHF', 'continual learning', 'reinforcement learning'),
    ...terms(3, 'model merging', 'task vectors', 'task vector', 'weight space', 'weight-space', 'model editing'),
    ...terms(2, 'fine-tuning', 'post-training'),
  ],
  'runtime-innovation': [
    ...terms(3, 'browser runtime', 'WebContainers', 'WASI', 'GPU virtualization', 'sandbox runtime'),
    ...terms(1, 'serverless'),
  ],
  'agi-si': [
    ...terms(3, 'recursive self-improvement', 'world model', 'autonomous learning', 'superintelligence'),
    ...terms(2, 'AGI'),
    ...terms(1, 'reasoning'),
  ],
  'cost-optimization': [
    ...terms(3, 'token routing', 'semantic caching', 'model cascading', 'inference cost'),
    ...terms(1, 'cheaper', 'efficiency'),
  ],
  'ai-security': [
    ...terms(3, 'agent sandboxing', 'prompt injection', 'jailbreak', 'runtime isolation', 'red teaming'),
    ...terms(1, 'safety'),
  ],
  benchmarks: [
    ...terms(3, 'SWE-bench', 'tokens/sec', 'leaderboard'),
    ...terms(2, 'benchmark', 'latency'),
    ...terms(1, 'eval', 'accuracy'),
  ],
  // Never won by keywords: it is where an item lands when no radar area claims it (`FALLBACK_CATEGORY`).
  general: [],
};

/**
 * Category for an item no radar area claims with at least `MIN_CATEGORY_SCORE`. It is neutral on purpose: a real
 * category here would stamp that category's why-it-matters claim and recommendation on an unrelated item.
 */
export const FALLBACK_CATEGORY = GENERAL_CATEGORY;

/**
 * The least keyword score that assigns a radar category. A single summary-only hit of a weight-2 generic word
 * (e.g. "retrieval" = 2) is too weak to decide the category; a weight-3 term anywhere (3) or a weight-2 term in
 * the title (2 x TITLE_WEIGHT = 4) is enough.
 */
export const MIN_CATEGORY_SCORE = 3;

/** A title match outweighs a summary match by this factor. */
export const TITLE_WEIGHT = 2;

/** What BuilderForce builds: autonomous execution, in-browser runtimes, local inference, training, AI spend. */
export const RELEVANCE_KEYWORDS: readonly WeightedTerm[] = [
  ...terms(3, 'autonomous', 'WebContainer', 'WebContainers', 'browser runtime', 'local inference', 'GGUF', 'llama.cpp', 'coding agent', 'MCP'),
  ...terms(2, 'agent', 'agents', 'agentic', 'quantization', 'fine-tune', 'fine-tuning', 'LoRA', 'on-device', 'WebGPU', 'WASM', 'sandbox', 'tool use'),
  ...terms(1, 'cost', 'pricing', 'cheaper', 'open-source', 'open source', 'inference', 'orchestration', 'runtime', 'workflow'),
];

/** Benchmarks whose name next to a score is a reproducible-result signal (evidence = verified). */
export const BENCHMARK_NAMES: readonly string[] = [
  'SWE-bench', 'MMLU', 'HumanEval', 'GPQA', 'GSM8K', 'AIME', 'LiveCodeBench', 'MT-Bench', 'ARC-AGI', 'HellaSwag', 'Terminal-Bench',
];

/** One fixed "why it matters" sentence per category (the angle on BuilderForce). */
export const WHY_IT_MATTERS: Readonly<Record<RadarCategory, string>> = {
  'llm-innovation': 'A model-architecture or compression advance that could make smaller, cheaper models viable for BuilderForce agents.',
  'local-inference': 'Moves LLM inference onto the user\'s own CPU, GPU or browser, which cuts AI spend and enables offline agent runs.',
  'agentic-ai': 'Bears directly on autonomous agent execution and orchestration, BuilderForce\'s core product surface.',
  'ai-memory': 'Affects how agents persist and retrieve context across runs, which drives answer quality and token cost.',
  'ai-training': 'A training or fine-tuning technique that could improve the models BuilderForce trains or routes to.',
  'runtime-innovation': 'Relevant to running agent code safely in the browser or at the edge, the WebContainers runtime direction.',
  'agi-si': 'Signals where frontier reasoning and self-improving systems are heading, which shapes the platform roadmap.',
  'cost-optimization': 'A way to cut tokens or inference spend, which BuilderForce can apply to routing and caching.',
  'ai-security': 'Touches sandboxing and attack resistance for agents that execute code and call tools on a user\'s behalf.',
  benchmarks: 'New evidence on model quality or speed that informs which models BuilderForce routes each task to.',
  general: 'Matched none of the radar areas; listed for awareness, with no specific angle on BuilderForce yet.',
};

export interface RecommendationTemplate {
  /** The recommendation title is `<prefix>: <item title>`. */
  prefix: string;
  rationale: string;
}

/** Rule-based recommendation per category (experiment, architecture improvement or roadmap opportunity). */
export const RECOMMENDATION_TEMPLATES: Readonly<Record<TopicalCategory, RecommendationTemplate>> = {
  'llm-innovation': { prefix: 'Evaluate for model routing', rationale: 'Benchmark it against the models in the routing policy and add it if it wins on cost per task.' },
  'local-inference': { prefix: 'Prototype local execution', rationale: 'Run it behind the local-inference path and measure latency and memory against the hosted default.' },
  'agentic-ai': { prefix: 'Experiment in the agent loop', rationale: 'Try the pattern in the agent runner on one workflow and compare completion rate and turns.' },
  'ai-memory': { prefix: 'Test in the memory layer', rationale: 'Trial it in recall and compare retrieval quality and tokens per answer with the current pack.' },
  'ai-training': { prefix: 'Trial in the training pipeline', rationale: 'Run it on the existing fine-tuning dataset and compare against the current adapter on held-out runs.' },
  'runtime-innovation': { prefix: 'Spike in the browser runtime', rationale: 'Spike it in the WebContainers runtime and record start-up time and compatibility gaps.' },
  'agi-si': { prefix: 'Track for the roadmap', rationale: 'Add it to the roadmap watch list and decide which agent capability it would unlock.' },
  'cost-optimization': { prefix: 'Apply to spend reduction', rationale: 'Apply it to routing or caching on a copy of last week\'s traffic and measure the saving.' },
  'ai-security': { prefix: 'Review against the sandbox', rationale: 'Test it against the agent sandbox threat model and close any gap it exposes.' },
  benchmarks: { prefix: 'Add to the eval suite', rationale: 'Add the benchmark to the internal eval suite so routing decisions use it.' },
};

/** Words that never carry meaning in a title (near-duplicate hashing and TF-IDF both skip them). */
export const TITLE_STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'from', 'by', 'at', 'as', 'is', 'are',
  'via', 'using', 'towards', 'toward', 'new', 'how', 'what', 'why', 'we', 'our', 'your', 'its', 'this', 'that',
]);
