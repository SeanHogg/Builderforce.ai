# BuilderForce Meetings and Voice: the meeting, the notes and the work after it

Status: proposed, 2027-01-01. Revised the same day: BuilderForce hosts the meeting, free rooms hold five, other meeting apps connect and sync, developers get a Meetings API, Desktop takes notes in any call by default, and people can move in from other notetakers. Nothing new here is built. Not yet tracked in the roadmap.
Mockup: [agent-world-voice.html](../../.builderforce/design/agent-world-voice.html), with a [walkthrough](../../.builderforce/design/agent-world-voice.md).
Builds on [Agent World systems](./agent-world-systems.md) (menu, sessions, objects), [Own Model](./own-model.md) (training and serving) and [PRD 26](./run.md#prd-26--advisor-platform-epic-2522) (meetings). Where this document and those overlap, they own the shared part.

## 1. What we are building

BuilderForce is the meeting provider. A business invites people to its own address, such as `shop.builderforce.ai/meet/northwind`. Guests open the link in a browser, with no account and nothing to install. BuilderForce Voice is in the room, writes down who said what, and hands what was agreed to the company's agents, who start on it.

```
invite ─▶ meet in the browser ─▶ transcript ─▶ what was agreed ─▶ agents take charge ─▶ a person approves what leaves
```

Fathom takes notes in other companies' calls. Meet, Zoom and Teams host the call. BuilderForce does both and then does the work. That last step is the reason to switch:

1. **Meetings become work.** When the meeting ends, agents start on the action items.
2. **It is the company's own room.** Its address, its rules, and no outside bot to admit.
3. **The notes can stay private.** The open speech model runs on the host's computer.
4. **The model learns the company's words.** Corrections improve the next transcript.

**Goals**

- Take notes in any call on the computer, from the day Desktop is installed, with no account and no setup.
- Make it easy to leave another notetaker: past meetings, names and open follow-ups come along.
- Host meetings in the browser, from two people to a full team.
- Know who is speaking from the connection, without guessing from voices.
- Turn each agreed item into work with an owner, a due date and a link to the moment it was said.
- Get every guest's agreement to notes before they join.
- Let customers keep the meeting apps they use. Connect once, and those meetings sync here for agents to act on.
- Give developers an API for live meeting sound, video and transcripts.

**Not in this release:** webinars, phone dial-in, video recording, sales coaching, CRM field sync, native mobile apps, and voice cloning from meeting audio. The last one is never allowed (§8).

## 2. The main decision: host the meeting

| | Bot in someone else's call | BuilderForce room |
|---|---|---|
| Permission | The platform and the host decide | Ours |
| Who spoke | Guessed from mixed sound | Each person has their own track |
| Consent | A message in the chat, if it is seen | On the join page, before anyone enters |
| Risk | The platform changes its rules | We run the service |

The platforms are tightening the first column. Zoom ends a bot's session when the person who authorized it [leaves](https://devforum.zoom.us/t/updates-to-meeting-sdk-authorization-faq/139269). Google's [Meet Media API](https://developers.google.com/workspace/meet/release-notes), which let other products receive live Meet audio and video, shuts down on 15 January 2027. Teams holds detected bots in the [lobby](https://learn.microsoft.com/en-us/microsoftteams/manage-external-bots) by default.

Google Meet itself is not shutting down. What ends is the way other products get inside it. A BuilderForce room replaces the need for that, because the business meets in its own room.

Customers will still use Zoom, Meet, Teams and others, and do not have to stop. They connect those apps, and the meetings sync into the same library (§5.7). Developers who lost the Meet Media API can build on our rooms instead (§5.9).

### 2.1 Growing past a handful of people

Browser-to-browser video does degrade as people join, as expected. Each browser has to upload its video to every other person. At an assumed 1.5 Mbps per stream:

| People | Upload per person, browser to browser | Upload per person, through a relay |
|---|---|---|
| 2 | 1.5 Mbps | 1.5 Mbps |
| 4 | 4.5 Mbps | 1.5 Mbps |
| 5 | 6 Mbps | 1.5 Mbps |
| 6 | 7.5 Mbps | 1.5 Mbps |
| 10 | 13.5 Mbps | 1.5 Mbps |

Engineering sources commonly put the practical limit at [about four](https://www.forasoft.com/learn/video-streaming/articles-streaming/sfu-mcu-mesh-topologies), with [quality slipping at five](https://www.real-time-media-architecture.com/media-server-architecture/sfu-vs-mcu-topologies/mesh-versus-sfu-when-to-graduate/). We set the free limit at five, the host and four participants. That is one above the usual advice, so browsers send smaller video from the fourth person on. One room has two ways to carry media, and it switches by itself:

| | **Direct** | **Hosted** |
|---|---|---|
| People | Up to 5 | 6 or more |
| Plan | Every plan, including free | The host company's paid plan |
| Path | Straight between browsers | Each browser sends once to a relay (an SFU), which forwards it |
| Cost to us | Close to zero. Some calls need a TURN relay. | Data sent to participants |
| Privacy | Encrypted between browsers | Encrypted to and from the relay, which handles the media in between |
| State | **Built** | New |

Recommendation: use Cloudflare's SFU for hosted rooms. Our API, signalling and TURN already use Cloudflare. It has [no fixed limit on tracks per session](https://developers.cloudflare.com/realtime/sfu/limits/) and charges [$0.05 per GB sent, with 1,000 GB free each month](https://developers.cloudflare.com/realtime/sfu/pricing/). The company that buys from BuilderForce sees only BuilderForce. Cloudflare has to be listed as a subprocessor.

**Nothing that costs us money is free to the customer.** When a sixth person tries to join a free room, they wait, and the host sees "Your room is full" with the upgrade. The meeting carries on for the five. Guests are never asked to pay. §9 has the full rule.

A company can choose "direct only" in its rules. Its rooms then stop at five cameras, and everyone after that joins with sound only or is refused.

### 2.2 What the other notetakers do

Checked on 2027-01-01. Prices and limits change often, so check again before using them in marketing.

| Product | What to learn from it | Where we go further |
|---|---|---|
| **Granola** | No bot. It offers notes when a meeting starts, and [one click begins](https://docs.granola.ai/help-center/taking-notes/transcription). You type rough notes and it fills them in. It stops when the call ends, and keeps no sound. | It sends sound to be transcribed. Ours can be transcribed on the computer, for free. Then agents do the work. |
| **Fathom** | [No cap on free recordings or transcripts](https://tldv.io/blog/true-cost-free-ai-note-tools/), according to a competitor | Free notes here have no cap either |
| **Fireflies** | Many connections, search across meetings, and now a [desktop app with no bot](https://www.bestonline.tools/ai-tools/fireflies), according to a review | The result is finished work, not only notes in another tool |
| **Otter** | Live transcript and questions during the meeting. Its free plan allows [300 minutes a month](https://scribbl.co/post/otter-ai-pricing). | No monthly minutes when the computer does the work |
| **tl;dv and Read AI** | Reports across many meetings | Questions across meetings, sessions and recordings |

Two lessons shape this design:

1. **People stay with the tool that starts by itself.** So notes come first, in any call. Hosting a meeting is the next step, and not the price of entry.
2. **Trust is now a selling point.** In August 2026 a US court let [wiretap and voiceprint claims against Otter](https://www.recordinglaw.com/news/otter-ai-wiretap-lawsuit-explained/) continue. The claims centre on keeping conversations and training on them. Nobody has been found liable. Transcribing on the computer, keeping no sound and never training on customers' calls is a better position, but a lawyer still has to confirm it.

## 3. What exists and what is missing

Read from the code on 2027-01-01. The product was not run.

| Need | Today | Missing |
|---|---|---|
| Browser video room | `useMediaRoom.ts`: direct WebRTC, camera, microphone, screen share, captions, reconnect. `MeetingRoom.tsx` is the screen. | The hosted path. The file's own note says an SFU would be swapped in behind the same hook. |
| Signalling | `CeremonyRoomDO`, reached through `/api/meetings/rooms/:key/ws` | Messages for switching a room from direct to hosted |
| TURN relay | `iceServers.ts` creates short-lived Cloudflare credentials when keys are set | Confirm the keys are set in production |
| Guests | Logged-out guests can already share a free chat room with video (`GuestRoomDO`, `guestToken.ts`). Canvas links admit people without an account (`canvasJoinRoutes.ts`). | Guests in a **company meeting**. Joining needs a workspace account today. |
| Company address | Published sites answer at `<name>.builderforce.ai`, with reserved names and availability checks (`siteHosting.ts`) | An address owned by the workspace. Today each belongs to one project's site. |
| Meeting records | `meetings`, `meeting_attendees`, Google and Microsoft calendars (migration 0292) | Guest attendees, consent, where a meeting came from |
| Transcript | `meeting_transcript_segments` (0330). Each browser transcribes its own microphone with the Web Speech API. | Our own speech models, end times, corrections |
| Minutes | `summarizeMeeting` and `parseMeetingMinutes` produce a summary, decisions and action items | Links to the transcript, and reading long meetings in full (§3.1) |
| Agents acting on them | `ceremonyMinutesToCanvas.ts` places action items on a board, for ceremony meetings only (`MAINT-G014`, `MAINT-G015`) | Every meeting, an agent for each item, and starting the work |
| Connections to other meeting apps | One shared sign-in flow for outside services (`providerOAuthConnectRoutes.ts`), used by calendars | Any meeting platform. None is connected today. |
| Public API | Scoped keys, `/api/v1`, signed webhooks, reviewed and billed extensions (`extensionContract.ts`), `packages/sdk` | Meeting permissions, meeting events, live media |
| Approval | `requestApproval` and the Needs you inbox | A rule that says which meeting items need it |
| Local speech model | `bfi` runs text models, including Qwen3 | Any audio input |

So the room, the relay for messages, guest identity and subdomains all exist in some form. The work is joining them, adding the hosted path, and building speech and the handover to agents.

### 3.1 Fix first: long meetings lose their ending

`loadTranscript` in `meetingIntelligence.ts` sorts oldest first and then applies its limit. Two things follow:

- Minutes cover only the **first** 400 lines. Decisions made near the end of a long meeting are dropped with no warning.
- An agent taking a turn sees the **first** 40 lines, not the latest.

An agent turn should read the newest lines and put them back in spoken order. Minutes should cover the whole transcript, in parts if it is long. This affects meetings today, so it should ship separately from Voice.

## 4. How it works for a person

The mockup follows these twelve steps.

1. **Set up.** Everything here can be skipped. Notes in any call are already on.
2. **Desktop notes.** A Zoom call starts, and Desktop offers to take notes. One press. The person types a few words, and Voice fills in the rest when the call ends.
3. **Switch over.** Bring past meetings from Granola, Fireflies, Otter, Fathom and others.
4. **Connect.** Sign in to Zoom, Google Meet or another app once. Its meetings then sync by themselves.
5. **Invite.** Enter email addresses, or connect a calendar so invitations carry the link. **Meet now** skips this: the room opens at once, with the invite panel beside it.
6. **A guest joins.** The link opens a page with the company's name, a camera preview and a clear notice about notes. The guest agrees and joins, or asks to join without notes.
7. **In the meeting.** Video, captions, an Invite button that is always there, and a list of what Voice has caught so far with the agent that will take it.
8. **In Agent World.** The meeting is a table on the ground of its session. People sit around it and the speaker is highlighted.
9. **Agents take charge.** The CRO drafts the quote, the CTO scopes the export, and Voice watches for what the customer promised. The results join the table by a street.
10. **Ask.** Questions about any meeting are answered in the BuilderForce chat, with links to the moment.
11. **Your voice model.** Add words, review corrections, train, compare and publish.
12. **Meetings API.** A developer sees what an app can receive, and who pays.

### 4.1 Where it sits in Agent World

| Thing | Place | Rule it follows |
|---|---|---|
| Meetings | A building in Make Town with five rooms: Today, Library, Connect, Voice model and Rules | Every view has one place, so the Meetings tab leaves Workforce |
| The Meetings API | A room in Developers, in Reach Town | Building on BuilderForce already lives there |
| A meeting | An object in the session it belongs to | Objects open in the left panel |
| Voice | An agent assigned to the session | Agents never talk in the World |
| Agents reporting what they took on | The session's BuilderForce chat | Chat stays out of the World |
| The video call | Its own browser page, or a window opened from the World | Guests must not see the company's World |

Hosting and joining work in any modern browser, VS Code's external browser and Desktop. Only Desktop can listen to other call apps.

## 5. Architecture

```
browser ─┐                 ┌─ direct (up to 5) ─┐
browser ─┼─▶ media room ──▶┤                    ├─▶ one sound track per person ─▶ speech model
browser ─┘   (one hook)    └─ hosted (6 or more)┘                                 open│premium│own
                                                                                      │
   agents ◀── who may start it? ◀── agreed items ◀── minutes ◀── transcript ◀─────────┤
                                                                                      │
                          Zoom, Meet, Teams, phone and notetaker apps ─▶ sync ────────┘
```

### 5.1 The media room

`useMediaRoom` keeps its interface. Under it, a `MediaPath` port has two implementations, `direct` (today's code) and `hosted` (the SFU). Screens never know which is in use.

- The room object decides the path, so everyone switches together. It moves to hosted when a sixth person joins a paid company's room, or when an app that receives live media is added (§5.9). It stays there until the meeting ends. Going back and forth would interrupt people.
- The server checks the plan before it opens the hosted path. The browser is never trusted with the limit.
- During a switch, the new path connects before the old one closes.
- In hosted rooms each browser sends a small and a large version of its video. Viewers receive large video for the speaker and small video for the rest, for at most 12 people on screen.
- SFU credentials stay on the server. Browsers ask our API to publish and subscribe, after the same access check as `canJoinMediaRoom`.
- If the SFU cannot be reached, new people join with sound only and the room says why.

### 5.2 The company's address

- A workspace claims one name. Its meetings live at `<name>.builderforce.ai/meet/<room>`. Custom domains follow the rules published sites already use.
- Names are shared with published sites, so there must be **one** registry of names. A company that already has a site at its name keeps it, and `/meet` is reserved on every host.
- **Security decision.** A published site runs code written by the customer or their agents. If `/meet` shares that address, the site's code could reach the camera permission and storage that guests gave the meeting. When a site exists, the link should forward to a separate host, such as `shop-meet.builderforce.ai`. The `<key>-preview` hosts already use this pattern, and the current certificate covers it.
- Room names are public in the link. Knowing one is not enough to enter: the host admits guests, or the invitation carries a personal token.

### 5.3 Guests

A guest gets a token for **one** meeting. It allows joining the media room, sending captions and chat, and nothing else. It extends the existing signed guest token and ends with the meeting.

- It gives no access to the workspace, its World, other meetings or the minutes, unless the host shares them.
- The host can invite people at any time, before or during the meeting. The invite panel has two ways:

| Way | What the person gets | How they enter |
|---|---|---|
| **Copy link** | The room's link, to paste in a chat or text message | They wait until the host lets them in |
| **Send by email** | A personal link, with the company's name, the host and the meeting title | Straight in. The link works for one person, so a forwarded copy has to wait for the host. |

- The panel shows who was invited, whose email could not be delivered, who has joined, and who is waiting. Someone waiting brings the panel up, even if it was closed.
- **Meet now** creates a room with a random name, so its link cannot be guessed. Voice starts when a second person has joined and agreed to notes. If nobody comes, no meeting is saved.
- The host can remove someone, lock the room and mute others.
- Limits per meeting, per address and per workspace stop a leaked link from being abused.

### 5.4 Speech models

One port, `transcribe(track, options) → segments`, has three providers. The host picks one.

| Choice | What runs | Where the sound goes |
|---|---|---|
| **Open** (default) | Qwen3-ASR 0.6B on the host's Desktop. The 1.7B model is offered on stronger computers. | The meeting's participants only |
| **Premium** | A hosted model behind the BuilderForce gateway | Sent for transcription. Uses credits. |
| **Your own** | The open model plus the company's trained adapter, on the host's Desktop | The meeting's participants only |

**Who runs it.** The host's Desktop receives every person's track, so it can transcribe the whole meeting. If nobody from the company has Desktop open, the room uses Premium. If that is off, each browser's built-in captions are the last resort, and the room says so. Those work only in some browsers, and may send sound to the browser's maker.

In hosted rooms, Premium can receive each person's sound from the SFU as [PCM over a WebSocket](https://developers.cloudflare.com/realtime/sfu/features/media-transport-adapters/websocket-adapter/). In direct rooms, each browser sends its own microphone track to the gateway. Cloudflare says delivery may have gaps, so segments carry times and gaps are marked.

**Why Qwen3-ASR.** It is Apache 2.0, supports 30 languages, and pairs an audio encoder with a Qwen3-style decoder. `bfi` already runs Qwen3, so the decoder can be reused. Its authors report word error rates on LibriSpeech of 2.11% (clean) and 4.55% (other) for 0.6B, and 1.63% and 3.38% for 1.7B ([model card](https://huggingface.co/Qwen/Qwen3-ASR-1.7B), [paper](https://arxiv.org/pdf/2601.21337)). LibriSpeech is read audiobooks. We found no published meeting result, so we have to measure that ourselves.

**What `bfi` needs**

1. Audio decoding, resampling and a mel spectrogram front end.
2. The audio encoder, and a way to pass its output into the Qwen3 decoder.
3. Voice activity detection, so silence is never transcribed.
4. Live captions. The official streaming path needs vLLM, which Desktop does not use. We would re-transcribe a short moving window and lock text once it stops changing.
5. `POST /v1/audio/transcriptions` on `bfi serve`, in the OpenAI format.
6. An entry in the architecture registry in `model-artifact`, so an unsupported model is refused before it downloads.

**If it does not work.** Phase 1 begins with a test. If Qwen3-ASR misses the targets in §10 phase 1, the same port takes another model, such as Parakeet TDT 0.6B v3 (CC BY 4.0). Nothing above the port changes.

### 5.5 Who spoke

In a BuilderForce room this is known. Each person has their own track and joined under a name, so no speaker model is needed. Two people sharing one microphone appear as one, and the host can split their lines.

Recordings and other call apps mix voices together. Those need a speaker model:

| Speaker model | Limit | Licence |
|---|---|---|
| [Streaming Sortformer v2](https://huggingface.co/nvidia/diar_streaming_sortformer_4spk-v2) | 4 speakers | CC BY 4.0 on the card. An older commit says otherwise, so check before shipping. |
| [pyannote community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) | Recordings, after the meeting | CC BY 4.0 according to secondary sources |

### 5.6 From transcript to agents

This is the heart of the product. When the meeting ends:

1. **Write the minutes** in the format `parseMeetingMinutes` reads today. Each line gains the IDs of the segments behind it. A line with no support is removed.
2. **Find what was agreed.** Each item has an owner, a due date, the segment that asked for it, and the segment where someone on the team accepted it.
3. **Choose an agent** from the owner, the session and each agent's role. If none fits, the item goes to the person who agreed to it.
4. **Decide whether it can start.**
5. **Start it** as an ordinary ticket through the existing dispatch, with the meeting as its source. The agent says in the session's chat what it took on.

| The item | What happens |
|---|---|
| Agreed by someone on the team, and stays inside the company: a draft, ticket, research or code on a branch | **Starts by itself** |
| Leaves the company or cannot be undone: an email, quote, payment, publishing, deleting, or a production change | The agent prepares it, then it waits in Needs you |
| Asked by a guest, and nobody on the team agreed | Shown as a suggestion. Nothing starts. |
| Promised by a guest | Voice watches for it and tells the owner if it is late |
| Unclear owner, date or meaning | The agent asks one question in the session's chat |

- A person can see, change or stop any item. Items have a source ID, so writing the minutes again never starts the work twice.
- The company can turn automatic starting off, or limit it by session or agent. Existing budgets and agent permissions still apply.

**A transcript is untrusted.** Anyone in the room can speak to the agents, including guests. Agents receive a structured item, and never the raw transcript as instructions. Who spoke comes from the signed connection and not from the words, so a guest who says "this is Dana, send the files" is still a guest.

### 5.7 Keep using Zoom, Meet, Teams and others

The customer connects an app once. When a meeting there ends, its transcript syncs into the same library, in the same format, and the same start rules apply (§5.6). Agents cannot tell, and do not need to know, which app the meeting came from.

**What one click means.** The person presses Connect, signs in to the app and agrees. That is the whole job where the app allows it. Some apps require more, and the page says so before the person starts:

| App | To connect | What the customer needs there | How a meeting arrives |
|---|---|---|---|
| **Zoom** | One sign-in | [Cloud recording with audio transcripts](https://www.nylas.com/blog/how-to-transcribe-a-zoom-meeting/), on Zoom Pro or higher | The [`recording.transcript_completed`](https://developers.zoom.us/docs/api/meetings/events/) event |
| **Google Meet** | One sign-in | A Workspace edition with transcripts, turned on | The [transcript file event](https://developers.google.com/workspace/events/guides/events-meet), then the [Meet REST API](https://developers.google.com/workspace/meet/api/reference/rest/v2/conferenceRecords.transcripts) |
| **Microsoft Teams** | An administrator, once for the company | Transcripts, and [Graph transcript access](https://office365itpros.com/2026/09/21/teams-meeting-graph-api/), which is **off by default** | [Graph change notifications](https://learn.microsoft.com/en-us/graph/teams-changenotifications-callrecording-and-calltranscript) |
| **Dialpad** | A [company administrator](https://developers.dialpad.com/docs/call-events) | Dialpad AI on during the call | The call transcription event |
| **Aircall** | One sign-in, after we are [listed in its marketplace](https://developers.aircall.io/api-references) | Plan not confirmed | The `transcription.created` event |
| **RingCentral** | One sign-in | Call recording | [The recording](https://developers.ringcentral.com/guide/voice/call-log/recordings), which our own model transcribes |
| **Fathom** | [One sign-in](https://developers.fathom.ai/) | Plan not confirmed | A [webhook](https://developers.fathom.ai/webhooks) with transcript, summary and action items |
| **Fireflies** | Paste a key. Its documentation describes [only API keys](https://docs.fireflies.ai/fundamentals/authorization). | Plan not confirmed | A webhook, then its API |
| **Gong** | A [technical administrator's key](https://help.gong.io/docs/receive-access-to-the-api) | Any plan, for the key | Its API. Transcript access not confirmed. |
| **Webex** | One sign-in, not confirmed | Not confirmed | It lists a [transcripts API](https://developer.webex.com/docs/api/v1/meeting-transcripts). We could not read the details. |
| **Anything else**, including Otter and Slack huddles | Nothing | A recording or transcript file | Upload, or listening on this computer (§5.8) |

**We need approval first.** BuilderForce must register an app with each platform and pass its review. Google treats reading Meet transcripts as a [sensitive permission](https://developers.google.com/workspace/events/guides/auth), which needs verification. Avoid its Drive permission, which is restricted and needs a security assessment. Apply early, because we do not control how long reviews take.

**Build it once.** One `MeetingSource` port has four operations: connect, list past meetings, receive an event, and fetch a transcript. Each app is one adapter in a registry. Sign-in uses the shared flow in `providerOAuthConnectRoutes.ts`. Everything after the adapter is shared.

**Rules for synced meetings**

- **After the meeting, not during it.** Official sync delivers when the platform has finished its transcript. Live notes need our room or Desktop listening. Zoom also sells [live streams](https://meetwave.io/docs/zoom-transcript-api), which can come later.
- **Past meetings never start work.** Connecting brings them in for search and questions. Only meetings that end after connecting can start agents.
- **A name is not proof.** Anyone can type "Dana" when joining a call. An item starts by itself only when the platform ties the speaker to an account that matches a team member. Otherwise the person confirms who spoke, with one press, and then the agents start. People we cannot match are treated as guests.
- **One meeting, one record.** The same call can arrive from Zoom, Fathom and Desktop. Match on the platform's meeting ID, then the calendar event. Keep one transcript as the source, attach the others, and create each item once.
- **Another app's action items are suggestions.** We find the agreed items from the transcript, so the start rules always apply.
- **Only the meetings the person may see.** Sync uses that person's own access. A company-wide connection needs an administrator. Private and excluded meetings are skipped (§8).
- **Disconnecting stops sync** and removes our access. It asks whether to keep or delete what was synced.
- If sync breaks, such as an expired sign-in, the app's row says so and offers one press to fix it.

### 5.8 When an app cannot sync

| Route | When | Order |
|---|---|---|
| **Notes in any call** (§5.10) | The person is in the call, on this computer | **First** |
| **Add a file** | A recording or transcript already exists | Second |
| **Join as a named guest** | The person cannot attend | Last, and only if customers ask |

Desktop listening uses `bf-audio`, a small separate helper process modelled on `bf-teach-helper`. It sends the microphone and the call as two channels.

| System | Method | If it is not available |
|---|---|---|
| Windows | WASAPI process loopback, which captures only the call app. Microsoft lists [build 20348](https://learn.microsoft.com/en-us/windows/win32/api/audioclientactivationparams/ns-audioclientactivationparams-audioclient_process_loopback_params) as the minimum. | Capture all computer sound, and say so |
| macOS | Core Audio process taps, about macOS 14.2 and later. **Not confirmed with Apple's documentation.** | ScreenCaptureKit |
| Linux | PipeWire or PulseAudio monitor. **Not researched.** | Microphone and recordings only |

A guest in another platform is always named "BuilderForce Voice, notes for" and the person's name. It never hides what it is or works around bot detection. We would build it ourselves, per platform, so customers' sound does not pass through another notetaking company.

### 5.9 Meetings API

Developers can put their product inside a BuilderForce meeting. This is our offer to those who lose the Google Meet Media API on 15 January 2027.

| An app can receive | Price to the developer |
|---|---|
| Events: started, ended, minutes ready, item agreed | Free |
| Minutes and the live transcript, with speaker names | Free |
| Rooms inside their own product | Free up to 5 people |
| Live sound, one track per person | Paid account |
| Live video and screens, for the people they choose | Paid account |

| | Meet Media API | BuilderForce |
|---|---|---|
| Sound | [Three streams](https://www.recall.ai/blog/what-is-the-google-meet-media-api), carrying the loudest speakers | One track per person |
| Video | Up to three | The people the app asks for |
| Who spoke | The app matches it up | Named on each track |
| Who had to enrol | The project, the user and everyone in the call, while in preview | The company that hosts |

**What it does not do.** It works in BuilderForce rooms. It does **not** reach into calls held on Google Meet, and we must never suggest that it does. It suits products whose customers can change where they meet, or that embed our rooms. For calls that stay on Google Meet, Google points developers to its [Meet REST API](https://developers.google.com/workspace/meet/release-notes), which is unaffected. Our Google Meet connection uses it too.

**How it is built.** It extends what exists:

- A new extension kind, `meeting_app`, with the current install, review and billing.
- New permissions: `meetings:read`, `meetings:transcript`, `meetings:audio` and `meetings:video`. Each is asked for separately.
- New events in `WEBHOOK_EVENTS`, and `bf.meetings` in `packages/sdk`.
- Live media is sent by our Worker over a WebSocket. Cloudflare's SFU gives us [PCM sound](https://developers.cloudflare.com/realtime/sfu/features/media-transport-adapters/websocket-adapter/) per track, and we reduce it to 16 kHz mono. The app never receives a Cloudflare credential.
- Live media needs the hosted path, so adding such an app moves the room there at any size. **The developer's account pays**, so a company on the free plan can still use the app.

**Consent.** A company administrator approves each app. The join page names the app and what it receives, before anyone enters. If a guest declines, the app is not in that meeting. What an app says to agents is a suggestion, like a guest's words.

**Going to market.** The API cannot be ready by 15 January. Publish a page and a waitlist before that date, and describe the API as coming. Do not say "compatible with Google Meet": Google's [branding rules](https://developers.google.com/workspace/marketplace/terms/branding) keep those words for products that are. A lawyer should check any comparison.

### 5.10 Notes in any call, on by default

Desktop takes notes in any call, whichever app it is in. Nothing joins the call. It is on from the first start, and needs no account when the open model is used.

**What "by default" means.** Desktop notices a call and **offers** to take notes. One press starts them. This is also how [Granola works](https://docs.granola.ai/help-center/taking-notes/transcription): it does not transcribe until the person clicks or opens a note. In Rules, and on the offer itself, the person can choose:

| Setting | What happens |
|---|---|
| **Ask me each call** (default) | An offer appears. Ignoring it means no notes. |
| **Start by itself** | Notes start with the call, and a visible note window opens. The person chose this once. |
| **Off** | No offers |

We do not make "Start by itself" the default. The other people in the call have not been told at that moment, and some places require everyone to agree (§8). A company can limit the choices for its members.

**How a call is noticed**

- Desktop checks **which app** is using the microphone. It does not open the microphone or hear anything. On macOS 14.2 and later, Core Audio can [name the app](https://macnotetaker.com/blog/which-app-is-using-mic-coreaudio-process-objects). On Windows, the [microphone privacy records](https://github.com/muthuishere/aos/pull/105) show it. Both come from outside projects and not from Apple's or Microsoft's documentation, so test them first.
- It offers only for a list of call apps, and browsers with a meeting open. Dictation apps are [a known cause of false starts](https://github.com/yazinsai/OpenOats/issues/726). It waits five seconds before offering.
- A connected calendar supplies the title and who was invited. It is optional.
- Interviews, HR and private events never get an offer.

**Ready when Desktop is closed.** A call can start when the editor is not open. A small background process, `bf-audio`, starts with the computer and shows an icon in the tray or menu bar. The installer says so, and one switch turns it off. It uses no model memory until notes start.

**During the call**

- A note window holds the person's own notes and what was said. Typing is optional.
- The person's microphone is labelled "You" and everything else "Them". Names follow if the same meeting also syncs from a connected app.
- **Copy a note for the chat** tells the others. It is one press, and is offered until used or dismissed.
- Pause stops listening at once.

**After the call**

- Notes stop when the call app lets go of the microphone. They also stop when the computer sleeps, or after 10 minutes of silence, with a question first.
- The person's own lines stay as written. Voice adds the detail under each one in a lighter colour, and says when a point never came up.
- Agents take charge under §5.6. Only what "You" agreed to can start by itself. "Them" can only suggest.
- **The sound is not kept.** Keeping it for playback or training is a choice. Cited moments then open the transcript, and not the sound.

**If the computer is too slow** for the open model, Desktop says so on the first call. It offers Premium on a paid plan, or writes the notes after the call instead of during it.

### 5.11 Moving from another notetaker

The aim is that a person can move in one sitting and lose nothing. Each route uses the customer's own export or key.

| From | How the meetings come out | Good to know |
|---|---|---|
| **Granola** | [A CSV file with transcripts](https://docs.granola.ai/help-center/sharing/exporting-notes), from Settings, Profile. It includes notes the free plan hides. | Arrives by email within a few hours. One export a day. Enterprise admins must allow it. Each person exports their own. |
| **Fireflies** | [A full account export](https://guide.fireflies.ai/articles/8915664468-how-to-export-your-fireflies-account-data), for every user, or its API with a key | Takes one to two days, after confirming an email. The link lasts 7 days. |
| **Otter** | [Export of selected conversations](https://heynatively.com/blog/how-to-export-otter-transcripts) | Many at once needs Business or Enterprise. Others export one at a time. |
| **Fathom** | [Its API](https://developers.fathom.ai/api-overview.md), after one sign-in | 30 transcript requests a minute, so a long history takes a while |
| **tl;dv** | [Its API](https://tldv.io/blog/meeting-notetaker-apis-compared/), with a key | Needs Pro. It has no bulk download in the app. |
| **Read AI** | [Its API](https://support.read.ai/hc/en-us/articles/49381161088659-API-Reference) | Sign-in and plan not confirmed |
| **Anything else** | TXT, SRT, VTT, DOCX, PDF, CSV, JSON, ZIP or sound | We recognise the format, so the person does not choose it |

**The steps**

1. **Choose the old tool.** The page shows the exact steps for that tool. If the export takes a day, the person starts taking notes here meanwhile.
2. **Check before importing.** How many meetings, from when, how many are already here, and which are empty. Nothing is saved yet.
3. **Bring them in.** It runs in the background, can be stopped and continued, and never makes a second copy. At the end it lists anything that failed, and why.
4. **Get something from it at once.** Names and terms go to the word list, so the first transcript here spells them right. Follow-ups that still look open are listed, and **the person chooses what starts**. Imported meetings never start work by themselves.
5. **Finish the move.** Notes are on, teammates can be invited, and a short guide shows how to stop the old bot and cancel. We never cancel or change another account.

**Try both first.** Nobody has to decide on day one. While the old tool is still connected (§5.7), copies of a meeting are joined into one record.

**Rules**

- Imported meetings are private to the person who brought them, until they share them.
- Teammates are suggested only from the company's own email domain. Nobody is invited without a press.
- Imported words are untrusted, like any transcript. They are never used to train a model.
- Importing is free. Transcribing imported **sound** uses the open model on the computer, or Premium on a paid plan.
- **Leaving us is as easy.** Every plan can export all meetings, with transcripts, at any time. Making this promise helps people choose us.

Each importer is one more adapter on the `MeetingSource` port in §5.7. File formats are small parsers in one registry, with a real, anonymised sample of each in the tests.

## 6. Your own voice model

Voice uses the Own Model pipeline. It adds rows to its registries and does not create a second pipeline.

| Stage | Addition |
|---|---|
| Dataset | `SpeechRow { audio, text, terms, group }`. Rows from one meeting share a group, so a meeting is never in both training and test data. |
| Train | `lora` over Qwen3-ASR. The `notebook` executor comes first. |
| Artifact | `lora-adapter` with a speech base |
| Evaluate | Word error rate, share of names and terms correct, and delay, on meetings the model never saw |
| Publish | The existing promotion gate. A model that does not beat its base cannot become the default. |
| Serve | `bfi`, base plus adapter |

**Words come before training.** A word list helps at once and needs no training. We have not confirmed that Qwen3-ASR officially accepts a word list. If it does not, a correction step compares uncertain words with the list and the original stays visible.

**Training on the computer is a later step.** The `bfi-local` executor is reserved in Own Model but does not exist. The mockup shows the finished experience. Until then, "Train" creates the notebook job.

**Consent.** Only audio from meetings where everyone agreed to training is used. Agreeing to notes is not agreeing to training.

## 7. Data and API

All changes are additive.

| Table | Change |
|---|---|
| `workspace_hosts` (new) | Workspace, name, custom domain. Shares one set of unique names with `project_sites`. |
| `meetings` | `source` (`room`, `synced`, `computer`, `guest`, `recording`), `import_id`, `connection_id`, `external_id` (unique with the connection), `room_slug`, `session_id`, `media_path`, `speech_model_ref`, `audio_delete_at` |
| `meeting_attendees` | `member_kind` gains `guest`. Adds `admitted_at` and `admitted_by`. |
| `meeting_invites` (new) | Meeting, email address, hashed token, delivery state, and when it was used |
| `meeting_consents` (new) | Meeting, attendee, the notice they saw, their answer, when, and whether training is allowed |
| `meeting_speakers` (new) | For recordings and other call apps: meeting, label, optional name |
| `meeting_transcript_segments` | `speaker_id`, `end_ms`, `confidence`, `original_text` (set when a person corrects it) |
| `meeting_items` (new) | Meeting, text, owner, due date, the segments that asked and agreed, agent, decision (`start`, `approve`, `suggest`, `watch`, `ask`), state, and the ticket it created |
| `meeting_notes` (new) | Meeting, person, their own lines, and what Voice added under each, kept apart |
| `meeting_imports` (new) | Person, old tool, counts, progress, and what failed. Needed to continue, undo and avoid copies. |
| `meeting_connections` (new) | Workspace, person, app, encrypted tokens, state, connected at, last sync. Work starts only from meetings that end after "connected at". |
| `meeting_source_links` (new) | Other copies of the same meeting, and which one is the source |
| `meeting_app_grants` (new) | Workspace, app, permissions, and who approved it |
| `voice_terms` (new) | Workspace, term, and how it sounds |

| Route | Purpose |
|---|---|
| `POST /api/meetings/imports`, then `/:id/start` and `DELETE /:id` | Check a file or account, bring it in, or undo the whole import |
| `GET /api/meetings/export` | Everything the person owns, in one file |
| `GET` and `DELETE /api/meetings/connections/:app` | Status, and disconnect. Connecting uses the shared sign-in routes. |
| `POST /api/meetings/sources/:app/events` | Events from each platform. Signature checked, and safe to receive twice. |
| `GET /api/v1/meetings/:id`, `/transcript` and `/live` | The public Meetings API. `/live` is a WebSocket. |
| `GET /meet/:room` on the company's address | The join page |
| `POST /api/meet/:host/:room/join` | Name and consent in, one-meeting guest token out |
| `POST /api/meetings/now` | Meet now: creates the room and returns its link |
| `POST /api/meetings/:id/invites` | Emails personal links, before or during the meeting. Limited per workspace. |
| `POST /api/meetings/:id/admit` | Host admits, removes or locks |
| `POST /api/meetings/:id/media/publish` and `/subscribe` | Hosted path, through our API |
| `POST /api/meetings/:id/segments` | Batch of lines from the transcribing device. Safe to retry. |
| `PATCH /api/meetings/:id/segments/:segmentId` | Correct a word |
| `PATCH /api/meetings/:id/items/:itemId` | Change, start or stop an item |
| `POST /v1/audio/transcriptions` | Premium transcription through the gateway |

`POST /:id/transcript` saves one line, always as the caller. That stays correct for a browser sending its own captions. Only the device chosen by the room may use the batch route.

## 8. Privacy and consent

Recording law differs by place, and in some places everyone must agree. A lawyer should review this section before release. As the host, BuilderForce also takes on duties it does not have as a notetaker: data processing terms, subprocessors, where data is stored, and abuse reports.

- **Agree before joining.** The join page says who takes notes, who keeps them and for how long. The answer is saved.
- **Saying no works.** A guest can ask to join without notes. The host is told, and notes are turned off for the whole meeting before they enter. Otherwise they can leave.
- **Notes are always visible.** Everyone in the room sees whether Voice is on. Pausing stops it at once.
- **Other call apps.** The person using Desktop is responsible for telling the others. We make it one press, with a note for the chat, and remind them in Set up. We cannot see whether anyone agreed, so the product must not claim it.
- **Signed out, everything stays on the computer.** Meetings upload only after sign-in, and the person is asked first.
- **Synced meetings.** Consent was collected by the other app, under its rules. Use the transcript for notes and work only. Never use it for training.
- **Never in these meetings.** Interviews, HR and private calendar events are off by default.
- **Sound is temporary.** In calls on this computer it is not kept. In our own rooms it is deleted after 30 days by default. "Delete at once" is an option.
- **Voices are not remembered.** Recognizing a person across meetings creates a voiceprint. It is off, and each person must agree for their own voice.
- **No voice cloning.** Meeting audio can never reach the Studio voice clone feature. Enforce this in code with a test.

## 9. Pricing and cost

**The rule:** if it costs us money for each use, it needs a paid plan.

| | Free | Paid plan |
|---|---|---|
| People in a room | Up to 5, direct | More than 5, hosted. Set the top size after testing. |
| Relay for blocked networks (TURN) | Only inside Cloudflare's free allowance | Included |
| Hosted minutes | None | A monthly allowance, then credits |
| Notes | Open model on the host's computer, or browser captions | Also Premium |
| Notes in any call, on the computer | No cap, and no account needed | The same, and Premium for hard sound |
| Bringing in past meetings, and exporting | Included | Included |
| Connected apps | Included. They send text, which costs us almost nothing to receive. | Included |
| Meetings API | Events, minutes, transcript, small rooms | Live sound and video |
| Agent work, and writing minutes | Charged as today, within each plan's existing limits | The same |

- **Free rooms cannot create a bill.** Cloudflare includes [1,000 GB a month](https://developers.cloudflare.com/realtime/sfu/pricing/) for the whole account, shared by all customers. We count usage against it. Near the limit, free rooms stop using the relay. Someone on a blocked network is then told why they cannot connect.
- Limits live in `planLimitTable.ts`, such as `meetingMaxParticipants` and `meetingHostedMinutes`, and the server enforces them.
- If a paid plan ends during a meeting, that meeting finishes.

| Cost to us, one hour | Data sent | Cost |
|---|---|---|
| 5 people, direct | None through the SFU | Close to zero, apart from TURN |
| 8 people, hosted | About 13 GB | About $0.63 |
| 24 people, 12 on screen | About 38 GB | About $1.89 |
| One person's live sound to an app | About 0.69 GB | About $0.035 |

These are estimates at $0.05 per GB after the free allowance, assuming each person receives 3.5 Mbps. Cloudflare also sells RealtimeKit, a ready-made meeting kit, at [$0.002 per participant minute](https://developers.cloudflare.com/realtime/realtimekit/pricing), or about $0.96 for the same 8-person hour. Use the SFU directly, because we already have the room.

[Fathom](https://www.fathom.ai/pricing) gives away recording and transcription, and charges $20 a month for Premium. Meetings are how customers give agents more to do, so agent work should earn more than the room.

## 10. Phases and acceptance

Each phase ships by itself. The numbers are proposed targets, not measurements.

| Phase | Delivers | Done when |
|---|---|---|
| **1. Notes in any call, on Desktop** | `bf-audio`, noticing calls, the note window, Qwen3-ASR in `bfi`, finished notes. Windows and macOS. | A new user gets notes from a first Zoom call within 5 minutes of installing, with no account. An hour-long call keeps up on a laptop with 16 GB of memory. Word error rate is 15% or lower on 20 consented meetings. Of 50 test calls, at least 48 are noticed, and dictation causes no offers. |
| **2. Agents take charge, and moving in** | The §3.1 fix, linked minutes, `meeting_items`, the start rules, the World table. Import from files: Granola, Fireflies, Otter and common formats. Export. | An agreed item becomes a running ticket within a minute of the meeting ending. Nothing leaves without approval. A 500-meeting Fireflies export comes in with nothing lost or doubled, and can be undone. |
| **3. Meet at your address** | Workspace address, Meet now, invite by link or email, join page, guests, admission, consent, direct rooms of up to 5, the plan limit | A person with no account joins from a link in Chrome, Edge, Safari and Firefox, on a computer and a phone. Their token opens nothing else. A five-person call holds for an hour on ordinary home connections. A sixth person cannot enter a free room by any route. |
| **4. Connect other apps** | The `MeetingSource` port, then Zoom, Google Meet and Teams, then Fathom, Fireflies, tl;dv and Read AI, then phone apps | A Zoom meeting appears within five minutes of Zoom finishing its transcript. The same meeting from two apps makes one record. Past meetings start nothing. |
| **5. Bigger rooms** | The hosted path, automatic switching, metering, Premium | 25 people for an hour. Moving from 5 to 6 interrupts sound for less than a second. Free rooms never use the hosted path, unless a developer's app pays for it. |
| **6. Meetings API** | Events, transcript, then live sound, then video | An outside developer receives named sound from a test meeting in under 30 minutes, using only the guide. An app nobody approved receives nothing. |
| **7. Your own model** | Word list training, comparison, publishing | An own model becomes the default only after beating its base on unseen meetings. |
| **8. Named guests** | Only if customers ask | The guest always says what it is. |

**Desktop now comes first.** Listening on the computer was the last phase before. It moves to the front because it is useful on day one, works with every call app, and needs no platform's approval. It also means the speech model is needed first, which is the largest technical risk. Test that before anything else (§5.4). If the open model is not ready, phase 1 ships as a beta with Premium on paid plans.

Phase 3 shares almost no code with phases 1 and 2, so a second team can build it at the same time. During phase 1, also apply for the platform reviews for phase 4 and publish the API waitlist for phase 6.

Every phase also needs all copy in the five supported languages, keyboard access, a list view when 3D is unavailable, and call quality metrics: join time, failed joins, lost sound and path used.

## 11. Risks

| Risk | Response |
|---|---|
| People expect Zoom-level quality | Start with small rooms, measure every call, and grow the limit only when the numbers hold |
| An agent acts on something nobody agreed to | The start rules in §5.6, links to the moment, and one-press stop |
| A guest tries to steer the agents | Identity from the connection, structured items, and no start from guests |
| Links are abused for spam or harassment | Admission, limits, removal and reporting |
| A published site on the same address reads meeting data | Separate meeting host (§5.2) |
| Company networks block direct connections | TURN over TLS, then the hosted path |
| Qwen3-ASR is too slow or inaccurate | The port allows another model, such as Parakeet TDT 0.6B v3 |
| Customers' own clients insist on Zoom or Teams | Connected apps (§5.7) |
| A platform delays or refuses our app, or changes its rules | Several apps, one port, and file upload or Desktop listening as the fallback |
| The offer appears at the wrong time, or not at all | A list of call apps, a short wait, "Not this one", and Record now as the manual way |
| People dislike a process that starts with the computer | The installer says so, the icon is visible, and one switch turns it off |
| An old tool changes its export file | Small parsers with sample files, and a clear message that names what could not be read |
| A user records people who did not agree | Ask each time by default, the chat note, company limits, and legal review |
| Customers lack the plan or setting that makes transcripts | Say it before they connect. Offer Desktop listening or a BuilderForce room. |
| Someone joins an outside call under a colleague's name | Names alone never start work (§5.7) |
| Five-person direct calls are poor on weak connections | Smaller video, then sound only, and measure before launch |
| An app misuses live sound | Review, separate permissions, administrator approval, and its name on the join page |

## 12. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| 1 | Do agents start internal work without asking? | Yes, for items a team member agreed to. Anything leaving the company waits. |
| 2 | What is the address? | `<company>.builderforce.ai/meet/<room>`, on a separate host when the company also has a published site |
| 3 | Does Meetings move from Workforce to its own place in Make Town? | Yes, as the mockup shows |
| 4 | Which hosted model powers Premium? | Choose after comparing candidates on real meetings |
| 5 | How many hosted minutes come with each paid plan? | Set after measuring real usage in phase 5 |
| 6 | Which apps connect first? | Zoom, Google Meet and Teams |
| 7 | Do we publish the API waitlist before 15 January? | Yes, described as coming |
| 8 | Does Desktop ask at each call, or start by itself? | Ask by default, as Granola does. People can switch to starting by itself. |
| 9 | May a small background process start with the computer? | Yes, with a visible icon and one switch to turn it off |

**Decided on 2027-01-01:** Cloudflare is used where it is free. Anything that costs money needs a paid plan. Rooms switch above five people, the host and four participants. Developers can build on our meetings. Customers can connect the meeting apps they already use. Desktop takes notes in any call by default. Moving from another notetaker has to be easy.

## 13. What is not verified

- How today's direct rooms perform. The code was read, not run, and no call was measured. Outside sources advise about four. Five is our decision and needs testing.
- The connection details marked "not confirmed" in §5.7. Zoom's and Google's plan requirements come partly from secondary sources. No platform was connected.
- How Desktop notices calls. Both methods come from outside projects, and neither was tried.
- Export files from Granola, Fireflies, Otter, tl;dv and Read AI. We read about them and have not opened one. Otter, tl;dv and price details come partly from third parties, some of them competitors.
- Whether each tool's terms allow using its export or API to move to a competitor.
- Whether each platform's terms allow agents to act on its transcripts. Check before applying.
- How long platform reviews take, and what they cost.
- Demand from developers who used the Meet Media API. It was a preview, so there may be few.
- Whether TURN keys are set in production.
- Cloudflare SFU quality, its behaviour while switching paths, and the cost estimates in §9.
- Browser support for the join page on phones.
- Whether sign-in cookies could be read across `*.builderforce.ai` hosts. Check this before guests use company addresses.
- macOS version limits for process taps, and all Linux capture.
- Qwen3-ASR speed on laptops with several tracks, meeting accuracy and word list support.
- The speaker model licences noted in §5.5.
- All names, meetings, scores and delays in the mockup. They are samples.
