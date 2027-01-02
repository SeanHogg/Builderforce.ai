# BuilderForce Meetings and Voice in Agent World

[Open the interactive design](agent-world-voice.html) · [Notes in any call](agent-world-voice-desktop.png) · [Switch over](agent-world-voice-switch.png) · [Connect other apps](agent-world-voice-connect.png) · [Meet now and invite](agent-world-voice-invite.png) · [A guest joins](agent-world-voice-guest.png) · [In the meeting](agent-world-voice-call.png) · [In the World](agent-world-voice.png) · [Agents take charge](agent-world-voice-minutes.png) · [Meetings API](agent-world-voice-api.png) · [Spec](../../docs/specs/agent-voice.md)

## What changes

Desktop takes notes in any call, on the computer. BuilderForce also hosts meetings, at the company's own address. Guests join in a browser. Voice takes the notes, and agents start on what was agreed. Meetings held in Zoom, Meet, Teams and other apps sync in and follow the same rules. Meetings gets its own building in Make Town, and each meeting becomes an object in the session it belongs to.

## Walk through it

Use the numbered bar at the top.

| Step | Try |
| --- | --- |
| 1. Set up | Every part can be skipped. Notes in any call are already on. Switch to **Signed out** to see what needs an account. |
| 2. Desktop notes | A Zoom call has started. Press **Take notes**, type a few words, then press **End** in the call. Your lines stay, and Voice fills in the rest. **Not this one** shows what happens without notes. |
| 3. Switch over | Choose **Fireflies** or **Granola** and follow it to the end. Start one of the old follow-ups. |
| 4. Connect | Connect **Zoom**. Its earlier meetings sync, and seconds later a new one arrives. Open it from **Library** and confirm who spoke: the agents start. **Teams** needs an administrator, and **Fireflies** needs a key. |
| 5. Invite | Enter an email address and create a meeting. **Meet now** opens your room at once, with the invite panel ready: copy the link, or send it by email. Someone with only the link knocks, and you let them in. |
| 6. A guest joins | This is Lena's browser. Press **Agree and join**, or **Join without notes** to see what happens. |
| 7. In the meeting | Watch **Caught so far** fill up. Press **Invite** to add someone. Switch the account to **Free**, then use the button under the room to add a sixth person: the room is full, and the host sees the upgrade. |
| 8. In Agent World | The speaker is highlighted at the table. Press **Stop and write up**, or let the meeting end. |
| 9. Agents take charge | The CRO's quote lands on the ground after a few seconds. **Read and send** is the one thing that waits for a person. |
| 10. Ask | Choose a suggested question, then open one of its sources. |
| 11. Your voice model | Add a word, train, compare and publish. |
| 12. Meetings API | What an outside app can receive, who pays, and how it compares with the Google Meet Media API. |

The switches for notes in any call, and for letting agents start by themselves, are in **Meetings, Rules**.

Link straight to a step with `#step-` and one of `setup`, `desk`, `switch`, `connect`, `invite`, `now`, `guest`, `call`, `world`, `minutes`, `ask`, `model` or `apps`.

## What is simulated

Nothing is recorded, transcribed, trained or sent, no video connects, and no outside app is contacted. The people, meetings and scores are samples. Training on this computer shows the finished product and not the first release. The web and VS Code views offer listening to other call apps, although only Desktop can do that.

## Editing

The source is in [agent-world-voice](agent-world-voice/). It adds to `agent-world-systems.src.html` without changing it. Rebuild from the repository root:

    node .builderforce/design/agent-world-voice/build.mjs
