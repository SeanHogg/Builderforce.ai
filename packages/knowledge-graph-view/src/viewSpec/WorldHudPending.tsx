/**
 * The world HUD's question / Colour / Height row before a knowledge view answers (mockup `#qhud`, M:598-599): the three primary
 * questions, "All {count} questions ▾", "Colour: None ▾" and "Height: Layers ▾", drawn from the SAME registries and words the
 * live row reads (`QuestionBar`, `colourTrigger`, `heightTrigger`), every control disabled with the reason. The row is never
 * absent: a session with no project, or a project still loading, shows it waiting; the knowledge view's own row replaces it
 * once it publishes (`SceneOverlay`, portalled into the HUD slot).
 */
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS, type KnowledgeGraphLabels } from '../labels';
import { colourTrigger } from '../surface/colourPresets';
import { heightTrigger } from '../surface/HeightPicker';
import { moreTrigger, questionSegItem } from '../surface/QuestionBar';
import { allQuestionsLabel, PRIMARY_QUESTIONS } from '../surface/questions';
import { defaultBuildingHeight } from '../surface/useBuildingHeight';
import { Seg, segButtonStyle } from '../surface/ui';

export interface WorldHudPendingProps {
    labels?: KnowledgeGraphLabels | undefined;
    /** Why nothing can answer yet (localized by the host): every control's tooltip. */
    reason: string;
}

/** The pending row's trigger words (the questions are the segment's own buttons): the same words the live row's triggers read. */
export function pendingHudWords(labels: KnowledgeGraphLabels): { all: string; colour: string; height: string } {
    return { all: allQuestionsLabel(labels), colour: colourTrigger(labels, 'none'), height: heightTrigger(labels, defaultBuildingHeight(true)) };
}

export function WorldHudPending({ labels = DEFAULT_KNOWLEDGE_GRAPH_LABELS, reason }: WorldHudPendingProps) {
    const words = pendingHudWords(labels);
    const first = PRIMARY_QUESTIONS[0]?.id ?? null;
    const note = (what: string) => `${what} · ${reason}`;
    return (
        <div className="hud aw-hud-slot" data-testid="agent-world-hud-pending" data-pending="" aria-disabled="true" title={reason}>
            <div className="aw-hud-group" data-testid="agent-world-hud-pending-row">
                <Seg
                    label={labels.surface.questionsLabel} value={first} onPick={() => {}}
                    items={PRIMARY_QUESTIONS.map((q) => { const item = questionSegItem(labels, q.id); return { ...item, disabled: true, title: note(item.label) }; })}
                    trailing={(
                        <button type="button" disabled data-pending-control="questions" aria-label={words.all} title={note(words.all)}
                            style={{ ...segButtonStyle(false, true), opacity: 0.5, cursor: 'default' }}>
                            {moreTrigger('more', words.all)}
                        </button>
                    )}
                />
                <button type="button" className="ds-btn sm" disabled data-pending-control="colour" title={note(words.colour)}>
                    {words.colour} <span aria-hidden="true">▾</span>
                </button>
                <button type="button" className="ds-btn sm" disabled data-pending-control="height" title={note(words.height)}>
                    {words.height} <span aria-hidden="true">▾</span>
                </button>
            </div>
        </div>
    );
}
