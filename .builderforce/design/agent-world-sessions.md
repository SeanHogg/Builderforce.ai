# One Agent World

[Open the interactive design](agent-world-sessions.html) · [Overview](agent-world-sessions.png) · [Build mode](agent-world-sessions-build.png)

## What changes

A person opens one world. The coast, forest, HQ and code districts share the same camera and locations. The left drawer continues to show activity, approvals, agents, editors, reviews and places. Session selection happens on the ground.

| Concept | How it behaves |
| --- | --- |
| World | The persistent arrangement of places, objects, terrain and session boundaries. World returns to the coast. City & HQ flies to the existing city. Map gives an overview with session markers. |
| Session | A named area with its own conversation. Selecting the boundary enters it. The number on its label counts objects. Start a session by naming it, choosing a colour and drawing a boundary. |
| System | The set of objects reachable by following streets in either direction. The direction of each street still matters to the workflow. A session may contain several Systems, individual objects or nothing yet. |
| Object | One building that keeps its identity and editor wherever it stands. It can belong to a System, a session, both or neither. |
| Landscape | Trees, beach furniture, paths and other scenery. Moving or removing scenery has no effect on object connections. |

## Try these scenarios

- Enter **Sales** in the northern woods. Open the revenue chart. Return to **World** and enter **Day to day** on the beach. Open **Brain** to see that conversation. Use **Session details** to see the objects in the boundary.
- Choose **New session**, enter a name, and drag on empty ground. Click once for a default footprint. **Add object** places work in the world. **Connect** creates streets.
- Choose **Build → Object** to move a single object, building, district or kiosk. **System** moves the connected set. **Session** moves a whole area by its label or interior. Drag a white corner to resize. **Move here** lets you bring a distant landmark, object or System to the current view.
- Choose **Build → Landscape** to add vegetation, paths, lamps, plazas or terrain patches. Close the picker to move existing scenery. Click a decoration to remove it. Press Escape to stop placing.
- **Done** returns to navigation. Use the arrows for undo and redo. **Tools → Save layout** stores a local snapshot including session messages. **Load layout** explicitly restores it in the same browser. These are sample data. Do not enter sensitive information.

## Decisions to review

The prototype uses non-overlapping rounded rectangles. Membership follows the centre of each object. When an object crosses a boundary, its streets remain connected and its earlier conversation stays with the original session. Moving the boundary carries its objects, landmarks and added decorations. Resizing changes coverage while leaving objects in place. Removing a boundary preserves the objects and streets.

For production, use stable session and object IDs. Opening an existing session must not rewrite its history. Show the destination and affected items before a cross-session move. Protect locked items, preserve permissions and check access before committing. Changing a location must never itself share content or transfer access. When a relationship crosses a boundary, keep the referenced object in one place and show its existing street only to authorized viewers.

## Scope

The design extends the [integrated Agent World prototype](agent-world-systems.html) and its [capability review](agent-world-systems-review.md). The city, drawer, room tools, site controls, replay and example agent runs come from that prototype. The timeline is a shared demonstration. Sessions have separate local messages and object scopes. They do not start live agent runs or provide production authorization, multi-user sync, or backend persistence. Base shoreline geometry is fixed. Build supports terrain patches and movable scenery.

The editable file is agent-world-sessions.src.html. Rebuild the standalone HTML from the repository root with the following command.

    node .builderforce/design/build-code-visualizer.mjs agent-world-sessions
