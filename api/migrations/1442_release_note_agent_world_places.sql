-- 1442 · Release note: the Agent World is an island of towns, sessions with their own ground, Systems and agents at work (2027-01-02).
--
-- `new`: AE-G123 (docs/specs/agent-world-systems.md §4, §5, §7, §8, §9). The body says what a person can do now. Its limits are
-- said in it: agents work in a saved session with an app, and a file of the whole World has no code city and no lines between objects
-- drawn in it, and arranges a shared World only for a role that may change its ground. The Map shows towns, sessions and objects;
-- Systems have their own list, so the body does not say that the Map names them.
--
-- Release notes have one body column (no per-locale text), as in 1434 and the notes before it. Fixed id so the migration is
-- safe to replay; `emailed_at` left NULL so the product-updates digest announces it once.
INSERT INTO release_notes (id, version, title, body, category, stage, published_at) VALUES
  (
    'a1b2c301-0029-4000-8000-000000001442',
    '2027.01.02',
    'Your work has a place now: the new Agent World',
    'The Agent World is now an island, and your work stands on it.

Find your way by place. Idea, Make, Run, Measure and Reach are towns. Choose one in the menu to fly there, and press a building to open its page beside the World.

Give each piece of work its own ground. Start a session, give it a name and a colour, and draw its boundary. Resize it when it grows. Merge two sessions when they turn out to be one: the objects keep their connections and the conversations become one.

Arrange it your way. Press Build to move objects, whole Systems, sessions, towns and scenery, or to add paths, trees and lamps. One Undo takes back your last step. Towns and scenery are shared by your workspace, so your role decides whether you can move them.

See what belongs together. Connect objects and they become a System, which you can name, find in the Systems list and fly to. The Map shows your towns, sessions and objects from above. Enter an object to see its parts, its flow and its checks.

Put an agent to work. Assign one to a session, say what it does and when the work is done, save it and run it. A different model then checks the result and shows its evidence. The session must be saved to your workspace and have an app for the agent to work in.

Take it with you. Import a 3D model (GLB, glTF, OBJ, STL or STEP), and export your office or the whole World as a GLB file. A file of the whole World has the real shapes and remembers where things stood; the code city and the lines between objects are not drawn in it. Open it here again to see what would change, then put things back in one step. One Undo takes all of it back. Sessions and objects are never created or deleted by it, and in a workspace your role decides whether you can do it.

Open the World: /create. Read more: /blog/your-work-has-a-place.',
    'new',
    'live',
    '2027-01-02 12:00:00'
  )
ON CONFLICT (id) DO NOTHING;
