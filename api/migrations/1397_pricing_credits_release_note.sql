-- Keep this note in admin drafts until the new prices, AI credits, data caps and retention are live.
-- `improvement`, not `new`: this is a change to how plans are priced and metered, not a new capability.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES (
  'a1b2c301-0029-4000-8000-000000001397',
  'Unreleased',
  'Lower prices, AI credits and unlimited Auto',
  'Pro and Teams now cost less, and Teams starts at three seats. Plans now include AI credits that pay for premium models, images and video, and Auto, the default model route, is included on every plan and never uses credits. Run out of credits and Auto keeps working; buy a credit pack or upgrade when you want a premium model again, and you are never charged automatically. Each plan also has a data storage cap and a history retention window. At the cap, new writes pause while reading and export keep working, and nothing is deleted until your retention window passes. Container minutes now cover cloud runs that need a shell. The pricing page shows the numbers for each plan, and your usage meter shows credits, container minutes and storage.',
  'improvement',
  'in_development',
  NULL
)
ON CONFLICT (id) DO NOTHING;
