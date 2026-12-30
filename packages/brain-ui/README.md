# @seanhogg/builderforce-brain-ui

Shared React UI for the BuilderForce Brain: the chat transcript, the composer, tickets, project health and more. The same components run in the web app and in the VS Code extension. They are presentational; [`@seanhogg/builderforce-brain-embedded`](../brain-embedded) drives them.

```bash
npm install @seanhogg/builderforce-brain-ui
```

`react` and `react-dom` (`>=18`) are peer dependencies.

## Use

```tsx
import { Markdown } from '@seanhogg/builderforce-brain-ui';
import '@seanhogg/builderforce-brain-ui/styles.css';

export const Reply = ({ text }: { text: string }) => <Markdown content={text} />;
```

Import the stylesheet once. Colours come from CSS variables, so the host sets the theme. Component text comes from label objects, with English defaults named `DEFAULT_…_LABELS`.

## Entry points

| Import | What it is |
|---|---|
| `@seanhogg/builderforce-brain-ui` | All the components below |
| `@seanhogg/builderforce-brain-ui/diagrams` | `MermaidBlock`, `ChartBlock`, `Chart3DBlock` and `DIAGRAM_FENCES`. Install the optional peers it draws with: `mermaid` for diagrams, `three` for 3D charts |
| `@seanhogg/builderforce-brain-ui/styles.css` | The stylesheet |

## Components

| Area | Main exports |
|---|---|
| Transcript | `BrainTimeline`, `BrainConversationView`, `ToolStep`, `LiveActivity`, `Markdown` |
| Questions, approvals and errors | `QuestionCard`, `ToolConfirmBar`, `ChatErrorBanner`, `ModelFallbackNotice` |
| Composer | `BrainComposer`, `PromptPanel`, `PromptOptionsMenu`, `RecipientPicker`, `PersonaPicker` |
| Chat surface and history | `AiSurface`, `SurfaceHeader`, `SurfaceTabs`, `ChatHistoryList` |
| Tickets | `ChatTicketsPanel`, `OriginalRequest` |
| Uncommitted changes | `PendingChangesList` |
| BuilderForce model console | `EvermindConsole` |
| Projects | `Project360View`, `Sunburst`, `ProjectListView`, `HealthRing` |
| Connections, work status and spend | `ConnectionsPanel`, `WorkStatusPanel`, `WorkSpendPanel`, `SpendPill`, `SpendBreakdown` |
| Attachments | `AttachmentPreview` |
| Local models | `LocalModelList`, `LocalModelRow`, `InferenceModeFirstRun` |

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.

The package contains code ported from OpenClaw: any copy must also keep the notices in [THIRD_PARTY_NOTICES](./THIRD_PARTY_NOTICES).
