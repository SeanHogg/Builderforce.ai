---
title: Scan your codebase before the next pull request
date: 2026-12-06
description: Two upcoming VS Code commands bring Visualizer findings and ESLint into the composer. See what needs review, apply available lint fixes, and check what cleared.
tags: [vs-code, code-review, knowledge-map, product]
author: BuilderForce
---

# Scan your codebase before the next pull request

Suppose you’re reviewing a change to checkout. The cart and receipt calculate discounts in nearly identical blocks, and the test for an expired coupon is marked `todo`. ESLint also flags a declaration that can use `const`. Each finding belongs in the review, but only one comes with an edit your tooling already knows how to make.

## Start with the folder

In the upcoming BuilderForce VS Code extension, open a trusted workspace and type `/scan` in the composer. In a workspace with several folders, pick the one you want to review. The command runs the same analysis that feeds the Visualizer, without a model call or edits to your source. You can see duplicate code, dependency cycles, maintainability concerns and security-risk signals alongside findings from the project’s configured ESLint rules.

## Read the test evidence

In the checkout example, the unfinished coupon test gives the reviewer a specific question. What price should the customer pay once the coupon expires? The scan also flags skipped cases and tests where it could identify no assertion. An assertion inside a helper can warrant a closer look. Existing coverage reports add another piece of evidence. LCOV or Istanbul data supplies line coverage, and a `coverage-summary.json` file supplies branch totals. Missing measurements are called out separately from measured zero coverage.

## Apply a fix and check the result

Save your open changes, then run `/scan-fix` to apply the edits offered by ESLint. The command runs ESLint again, reports how many findings cleared, and refreshes the Visualizer findings. In our example, you can inspect the `const` change in the diff and spend the review discussing whether the discount rules should be shared and what the expiry test should assert. When the update reaches your editor, type `/help` to find both commands.
