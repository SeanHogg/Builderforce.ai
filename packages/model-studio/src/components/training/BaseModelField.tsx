/**
 * The browser executor's base: a `SUPPORTED_MODELS` Evermind, where it will train, and the
 * optional warm-start checkpoint + tokenizer. A base over the in-browser limit says the
 * notebook executor takes it instead.
 */
import type { HuggingFaceTokenizerSpec } from '@seanhogg/builderforce-memory-engine';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import { SUPPORTED_MODELS } from '../../types';
import { WarmStartBaseFields, type WarmStartNames } from './WarmStartBaseFields';

interface BaseModelFieldProps {
  baseModel: string;
  onBaseModel: (id: string) => void;
  browserFits: boolean;
  webgpu: boolean;
  baseCheckpoint?: ArrayBuffer;
  tokenizerSpec?: HuggingFaceTokenizerSpec;
  warmStartNames: WarmStartNames;
  onWarmStartNames: (update: (names: WarmStartNames) => WarmStartNames) => void;
  onBaseCheckpoint: (checkpoint: ArrayBuffer | undefined) => void;
  onTokenizerSpec: (spec: HuggingFaceTokenizerSpec | undefined) => void;
  onTokenizerError: () => void;
}

export function BaseModelField(props: BaseModelFieldProps) {
  const t = useStudioT('aiTraining');
  const { Select, LabelField } = useStudioHost().ui;
  const { baseModel, browserFits, webgpu } = props;
  const hint = browserFits ? (webgpu ? t('hybridWebgpuLora') : t('exactBrowserLoraCpu')) : t('baseNeedsNotebook');
  return (
    <div>
      <LabelField label={t('baseModel')}>
        <Select value={baseModel} onChange={(e) => props.onBaseModel(e.target.value)} className="ui-input">
          {SUPPORTED_MODELS.map((m) => (
            <option key={m.id} value={m.id}>{`${m.name} (${m.parameters}) — ${m.task}`}</option>
          ))}
        </Select>
      </LabelField>
      <p className="mt-1 text-xs flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: browserFits ? 'var(--success)' : 'var(--warning)' }} />
        {hint}
      </p>
      <WarmStartBaseFields
        hasBase={!!props.baseCheckpoint}
        hasTokenizer={!!props.tokenizerSpec}
        names={props.warmStartNames}
        onNames={props.onWarmStartNames}
        onBase={props.onBaseCheckpoint}
        onTokenizer={props.onTokenizerSpec}
        onTokenizerError={props.onTokenizerError}
      />
    </div>
  );
}
