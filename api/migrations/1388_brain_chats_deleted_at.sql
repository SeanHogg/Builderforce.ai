-- 1388 · brain_chats.deleted_at — a deleted chat is not an archived chat.
-- `DELETE /chats/:id` used to only archive, so a chat a person deleted and a chat they archived on
-- purpose were the same row state, and the 7-day hard purge could not tell them apart. Delete now
-- stamps `deleted_at` (and still archives); the storage measure skips deleted rows and the purge
-- removes only rows deleted more than 7 days ago. Archived chats keep counting toward the cap.
-- Expand only: a nullable column is added; nothing existing is altered or dropped.

ALTER TABLE brain_chats ADD COLUMN IF NOT EXISTS deleted_at timestamp;
