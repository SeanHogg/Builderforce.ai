/**
 * Text extraction (pdf, OOXML, ODF) — the ONE extractor lives in `@builderforce/agent-tools` (its existing owner, shared
 * with the knowledge sources). The documents service hosts it; this re-exports it and never forks it.
 */
export * from '@builderforce/agent-tools/documents';
