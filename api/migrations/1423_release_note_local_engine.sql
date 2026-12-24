-- 1423 · Release note: run AI models on your own machine with Synapse, the desktop app, or the bfi command line (2026-12-23).
--
-- `new`: Synapse, the desktop app, runs models on bfi, our own engine, inside its AI project types. Pick a project type and
-- a model sized for the machine is fetched (Qwen3, or a small Bonsai 1-bit model of 248 MB, 572 MB or 1.16 GB) and runs
-- offline. On-device turns are unmetered on every plan; training your own model is on Pro and Teams. Developers can install
-- the same engine as the standalone, MIT-licensed bfi CLI, which serves OpenAI-, Anthropic- and Ollama-compatible APIs on
-- 127.0.0.1:11434 by default. Speed figures are the measured CPU medians from the builderforce-inference bench notes
-- (Ryzen 7 7735HS, 8 threads, interleaved rounds on a busy machine); no claim against other engines is made.
-- The body points at the download page (/download).
--
-- Release notes have one body column (no per-locale text), as in 1365/1366/1378/1403/1409/1412/1414/1417. Fixed id so the
-- migration is safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001422',
    '2026.12.23',
    'Run AI models on your own machine, offline and unmetered',
    'Running a model on your own computer used to mean finding and installing a runtime, guessing whether a model would fit in memory, and wiring it into whatever you wanted to build. Now it is one download.

Synapse, the desktop app, runs models on bfi, our own engine, and the engine is built into its AI project types. Pick a project type (build a model from scratch, tune an existing one, or make a knowledge pack) and Synapse fetches a model sized for your machine: Qwen3, or on a smaller computer a Bonsai 1-bit model of 248 MB, 572 MB or 1.16 GB. It keeps working offline. On-device turns run on your computer and do not count against your plan, on every plan. You can chat with on-device models without an account; creating a project needs a free account, and training your own model is on Pro and Teams.

It is faster, too. On a Ryzen 7 7735HS laptop with 8 threads, generation went from 12.6 to 18.5 tokens per second on Qwen3-0.6B Q4_K_M, from 7.2 to 12.2 on Qwen3-0.6B Q8_0, and from 6.3 to 11.1 on Bonsai-1.7B 1-bit. Reading a 512-token prompt went from 53.7 to 86.9 tokens per second. Speculative decoding with a small draft model makes Qwen3-4B 1.41 times faster with identical output. These are medians of interleaved before-and-after rounds on a busy machine; a clean comparison against other engines on a quiet machine comes next.

Developers can install the same engine on its own: the bfi command line, open source under MIT. Download a release binary (with SHA256SUMS) or build it with Cargo, then run bfi fit, bfi pull and bfi serve, and point OpenAI-, Anthropic- or Ollama-style tools at http://127.0.0.1:11434. The Synapse installers include the command line too.

The installers are not signed yet, so the first launch shows a warning from your operating system; the download page says which option to choose.

Download it: /download.',
    'new',
    'live',
    '2026-12-23 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
