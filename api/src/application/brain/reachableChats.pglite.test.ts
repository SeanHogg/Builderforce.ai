/** One rule, asked about one chat (`resolveChatAccess`) and about many at once (`reachableChats`), against real Postgres (PGlite). */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('./chatCacheVersions', () => ({ bumpChatStructure: async () => undefined }));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

import type { Db } from '../../infrastructure/database/connection';
import { EVERY_TEAMMATE, reachableChats, resolveChatAccess } from './chatAccess';

let client: PGlite;
let db: Db;

beforeAll(async () => {
  client = new PGlite();
  // The columns the rule reads.
  await client.exec(`
    CREATE TABLE users (id varchar(36) PRIMARY KEY, email varchar(255));
    CREATE TABLE brain_chats (id int PRIMARY KEY, tenant_id int NOT NULL, user_id varchar(36), origin varchar(32) NOT NULL, visibility varchar(16) NOT NULL);
    CREATE TABLE chat_members (id serial PRIMARY KEY, chat_id int NOT NULL, tenant_id int NOT NULL, user_id varchar(36), invited_email varchar(255),
      status varchar(16) NOT NULL, updated_at timestamp NOT NULL DEFAULT now());
    INSERT INTO users VALUES ('ann', 'Ann@example.com'), ('bob', 'bob@example.com'), ('cat', NULL);
    INSERT INTO brain_chats VALUES
      (1, 7, 'ann', 'brainstorm', 'shared'), (2, 7, 'ann', 'brainstorm', 'locked'), (3, 7, 'bob', 'team', 'locked'), (4, 7, NULL, 'manager', 'shared'),
      (5, 7, 'bob', 'ide', 'shared'), (6, 8, 'ann', 'brainstorm', 'shared'), (7, 7, 'bob', 'brainstorm', 'locked'), (8, 7, NULL, 'team', 'locked');
  `);
  db = drizzle(client) as unknown as Db;
});
afterAll(async () => { await client.close(); });

const CHATS = [1, 2, 3, 4, 5, 6, 7, 8, 99];
/** Member, no longer a member, invited by address, and a member of the same chat number in another workspace. */
const seat = () => client.exec(`
  DELETE FROM chat_members;
  INSERT INTO chat_members (chat_id, tenant_id, user_id, invited_email, status) VALUES
    (2, 7, 'bob', NULL, 'active'), (8, 7, 'bob', NULL, 'removed'), (3, 7, NULL, 'ann@example.com', 'pending'), (7, 8, 'ann', NULL, 'active');
`);
beforeEach(seat);

it.each([['ann', [1, 2, 3, 4]], ['bob', [1, 2, 3, 4, 7]], ['cat', [1, 4]]])('regression: %s reaches the same chats whether asked one by one or together', async (userId, reaches) => {
  const together = await reachableChats(db, { chatIds: CHATS, tenantId: 7, userId });
  await seat();
  const one = [];
  for (const chatId of CHATS) if (await resolveChatAccess(db, { chatId, tenantId: 7, userId })) one.push(chatId);
  expect([...together].sort()).toEqual(one);
  expect(one).toEqual(reaches);
});

it('what every teammate reaches is no more than each of them does', async () => {
  const every = await reachableChats(db, { chatIds: CHATS, tenantId: 7, userId: EVERY_TEAMMATE });
  expect([...every].sort()).toEqual([1, 4]);
});
