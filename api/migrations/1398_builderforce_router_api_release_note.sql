-- Keep this note in admin drafts until the public router and the API wallet are live.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES (
  'a1b2c301-0029-4000-8000-000000001398',
  'Unreleased',
  'Call the Builderforce Router from any app, and pay as you go',
  'Use your bfk key with model builderforce/auto and the router picks a model for each request, then bills you the routed model''s cost plus a small fee and a share of what it saved against your baseline, never more than the baseline would have cost. Prefer a fixed model? Name it and turn on strict. Prepay an API balance in Billing, set a monthly budget and a rate limit on each key, and read every charged call on the usage page. The new API section in the docs covers keys, models, limits and the response headers.',
  'new',
  'in_development',
  NULL
)
ON CONFLICT (id) DO NOTHING;
