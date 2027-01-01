-- 1436 · Release note: the Agent World is where work is arranged, entered, handed to agents and checked (2026-12-31).
--
-- `new`: AE-G123 (docs/specs/agent-world-systems.md). Objects are added, moved and connected on the World's ground; any object
-- can be entered and read as parts, flow and checks; an agent's job in a session is described, saved, run, watched and
-- validated by a different model; the office has heights, levels, layers and nested pieces, reads and writes GLB, and replays
-- what was recorded; one icon opens the World and the chat in the editor extension and BuilderForce Desktop. Editing and GLB
-- export are on the web, and the body says so. The flat Board still opens from the World, so the body does not say it is gone.
--
-- Release notes have one body column (no per-locale text), as in 1403 and the notes before it. Fixed id so the migration is
-- safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001436',
    '2026.12.31',
    'Step inside your work: build it, run it and check it in one World',
    'The World is now where you do the work, not only where you look at it. On the web, press Add object and click the ground to place something. Drag it to move it, and drag from its connect handle to link it to something else. You no longer switch to a separate board for this.

Go inside what you made. Select an object, such as an email campaign, and press Enter. Parts shows what it is made of, Flow shows what passes from step to step, and Checks shows which rules pass and which need fixing. Press Fix to go to the part that needs work. A step that nobody counts is marked "not measured", not zero.

Give an agent a job and check the result. Open Agents, describe what the agent should do, what it may touch and when the work is done. Save it, run it, and watch or steer it as it works. Afterwards a different model checks each of your points and marks it passed, failed or not checked, with the evidence. The session must be saved to your workspace and have an app for agents to work in.

Model your office. Set the height of each piece, add levels and layers, and place pieces inside one another. Import a 3D model of up to 50 MB (GLB, glTF, OBJ, STL or STEP), and on the web export your office as a standard GLB file that opens here again. Give desks to people and agents, then replay what was recorded today, yesterday, this week or on a day you pick.

In BuilderForce Desktop and in the editor extension, one icon now opens the World and the chat together. There you can enter objects and read them; you change them on the web.

Read more: /blog/step-inside-your-work.',
    'new',
    'live',
    '2026-12-31 18:00:00'
  )
ON CONFLICT (id) DO NOTHING;
