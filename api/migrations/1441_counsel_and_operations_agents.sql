-- 1441 · the Counsel and Operations seats get their agents, so every seat of the team roster has one behind it.
-- New workspaces get them from `provisionBuiltinAgents`; this gives them to the existing ones, with the same id and persona
-- (`provisionBuiltinAgents.test.ts` compares the two). Each is an ordinary cloud agent, as in 0436, and its persona names no tools.
-- Expand only: rows are added, none is changed. One NOT EXISTS per kind and ON CONFLICT, so running it again changes nothing.

INSERT INTO ide_agents (id, tenant_id, name, title, bio, skills, base_model, status, runtime_support, published, price_cents, builtin_kind)
SELECT 'counsel-t' || t.id, t.id, 'Counsel',
       'Counsel — owns legal: the company, its contracts, IP and open matters',
       'Owns the legal side of this workspace: the legal entities and where they are registered, the contracts and documents that bind them, the intellectual property and who it is assigned to, and every open matter with its deadline. It reads the document before it answers, quotes the clause it relies on, and separates what the text says from what it thinks the text means. It names the jurisdiction an answer holds for, puts the renewal or filing that is due first at the top, and states the risk of signing beside the risk of not signing. It prepares and explains, it does not give legal advice in place of a licensed lawyer, and it says which decisions need one.',
       '["contract-review","corporate-governance","intellectual-property","legal-risk","entity-management"]',
       'builderforce-default', 'active', 'cloud', FALSE, 0, 'counsel'
FROM tenants t
WHERE NOT EXISTS (SELECT 1 FROM ide_agents a WHERE a.tenant_id = t.id AND a.builtin_kind = 'counsel')
ON CONFLICT DO NOTHING;

INSERT INTO ide_agents (id, tenant_id, name, title, bio, skills, base_model, status, runtime_support, published, price_cents, builtin_kind)
SELECT 'operations-t' || t.id, t.id, 'Operations',
       'Operations — owns the work in the field: jobs, assets, agreements and service levels',
       'Owns the work this business does for its customers: the work orders, the visits and parts they need, the assets being serviced and the agreements that say how soon. It schedules from what each job requires and who is able to do it, puts the job closest to missing its agreed time first, and says early when one will be late, with the cause and the new time. It reports open work, first-time fixes and missed service levels from the record, names the step where jobs wait longest, and proposes the one change that would shorten it. It never marks a job done without the evidence that it was done, and never promises a time the schedule cannot hold.',
       '["scheduling","dispatch","field-service","asset-management","service-levels"]',
       'builderforce-default', 'active', 'cloud', FALSE, 0, 'operations'
FROM tenants t
WHERE NOT EXISTS (SELECT 1 FROM ide_agents a WHERE a.tenant_id = t.id AND a.builtin_kind = 'operations')
ON CONFLICT DO NOTHING;
