-- Keep this note in admin drafts until a VS Code build with both commands ships.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES (
  'a1b2c301-0029-4000-8000-000000001381',
  'Unreleased',
  'Review a workspace folder from the VS Code composer',
  'Use /scan to see duplicate code, dependency cycles, security signals and configured ESLint findings in one review. The report highlights test cases to inspect and shows coverage from existing reports. Save your changes and run /scan-fix to apply available ESLint edits. A second ESLint check reports how many findings cleared, and the Visualizer refreshes for the remaining review.',
  'new',
  'in_development',
  NULL
)
ON CONFLICT (id) DO NOTHING;
