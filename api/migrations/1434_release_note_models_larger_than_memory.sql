-- 1434 · Release note: AI models larger than the computer's memory run on the person's own machine (2026-12-31).
--
-- `new`: bfi, our own engine, leaves the experts of a mixture-of-experts model in its file, reads them when a token needs
-- them and keeps the most used in memory. Available in the VS Code extension, BuilderForce Desktop (the desktop app) and
-- the bfi command line. The figures were measured at full size on one PC (Ryzen 7 7735HS, 62.8 GiB of memory, NVMe drive,
-- CPU only); no claim against other engines is made. The body says early that the speed suits work that can wait, not chat.
-- The transcript sentence matches the extension's README: signed-in chats sync unless the mode is Local only.
--
-- Release notes have one body column (no per-locale text), as in 1423 and the notes before it. Fixed id so the migration is
-- safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001434',
    '2026.12.31',
    'Run AI models larger than your computer''s memory',
    'Until now, BuilderForce refused to run a model that did not fit in your computer''s memory. Now it runs models larger than your memory on your own computer: in the BuilderForce extension for VS Code, in BuilderForce Desktop (the desktop app) and with the bfi command line.

It is slow, so use it for work that can wait: a review, a plan or a draft overnight, not a live chat. GLM 4.5 Air (Q4_K_M, a 73 GB download) writes 0.9 to 1.2 tokens per second on a PC with a Ryzen 7 7735HS, 62.8 GiB of memory and an NVMe drive. The first token of a short prompt comes 25 to 28 seconds after loading; a prompt of about 1,100 tokens took three minutes.

It works for mixture-of-experts models, which use only a few of their many "experts" for each token. bfi, our own engine, leaves the experts in the file on your drive, reads them when a token needs them and keeps the most used in memory. The answers do not change with how much is in memory. You can also give a model that does fit less memory: Qwen3 30B-A3B (Q4_K_M, 18.6 GB) runs at 5.6 to 5.9 tokens per second with everything in memory. With its experts limited to 8 GiB it uses 9.3 GB in total and runs at 3.4 to 3.7 on the first answer and 3.1 to 3.3 on the second.

Memory is chosen for you: what is free, less 2 GiB. When other programs need memory, the model gives some back within a few seconds and takes it again later. To set a size yourself, use the extension setting builderforce.localModels.expertMemory, or BFI_EXPERT_MEMORY with the command line. On a Mac, set a size if it starts to swap, because the system reports too much free memory.

Once downloaded, the model works offline, and your prompts and its answers go to no model provider. If you are signed in to the extension, chats can sync to your BuilderForce account; choose Local only to keep them on your machine. On-device turns run on your computer and do not count against your plan, on every plan. These models run on the CPU, and not in the browser.

Download it: /download. Read more: /blog/run-models-larger-than-your-memory.',
    'new',
    'live',
    '2026-12-31 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
