/**
 * Publish a trained artifact's runnable `.evermind` package as a callable model, then test,
 * benchmark or roll it back. Mounted with a `key` per artifact, so a new artifact starts a
 * fresh publish state with its own default name.
 */
import { useCallback, useState } from 'react';
import { formatBytes } from '@builderforce/format-bytes';
import { useStudioHost, useStudioRoleGate, useStudioT } from '../../host/ModelStudioHost';
import type { PublishedEvermindModel, PublishedEvermindResult } from '../../client';
import type { BrowserTrainedArtifact } from '../../engine/protocol';

interface PublishModelSectionProps {
  artifact: BrowserTrainedArtifact;
  defaultName: string;
  /** The held-out split the server scores the package on; publishing needs one. */
  datasetId: string;
  baseModel: string;
  appendLog: (message: string) => void;
  onModelPublished?: (model: PublishedEvermindResult) => void;
}

const BENCHMARK_MIN_CHARS = 20;
const OUTPUT_STYLE = { background: 'var(--surface-sunken)', color: 'var(--text-primary)' } as const;

export function PublishModelSection({ artifact, defaultName, datasetId, baseModel, appendLog, onModelPublished }: PublishModelSectionProps) {
  const t = useStudioT('aiTraining');
  const { client, format: fmt, errorText, ui } = useStudioHost();
  const { Select, Button } = ui;
  const [name, setName] = useState(defaultName);
  const [isPublishing, setIsPublishing] = useState(false);
  const [published, setPublished] = useState<PublishedEvermindResult | null>(null);
  const [testPrompt, setTestPrompt] = useState(t('testPromptDefault'));
  const [testOutput, setTestOutput] = useState('');
  const [benchmarkCorpus, setBenchmarkCorpus] = useState('');
  const [benchmarkOutput, setBenchmarkOutput] = useState('');
  const [versions, setVersions] = useState<PublishedEvermindModel[]>([]);
  const [rollbackTarget, setRollbackTarget] = useState('');
  // Publish and roll back are Developer actions (the server's requireRole): disabled with the role sentence, never hidden.
  const developerGate = useStudioRoleGate('developer');

  const publish = useCallback(async () => {
    if (!name.trim() || !datasetId) return;
    setIsPublishing(true);
    try {
      const result = await client.publishEvermindModel({
        name: name.trim(),
        model: artifact.evermindPackage,
        tokenizer: artifact.tokenizer,
        description: t(artifact.rung === 'lora' ? 'publishDescription' : 'publishDescriptionTrained', { model: baseModel }),
        // The server loads the package and scores it on this dataset's held-out split.
        datasetId,
      });
      setPublished(result);
      void client.listEvermindModels()
        .then((models) => setVersions(models.filter((model) => model.slug !== result.slug)))
        .catch((error: unknown) => appendLog(t('logVersionsLoadFailed', { error: errorText(error) })));
      appendLog(t('logPublished', { name: result.name, ref: result.ref }));
      onModelPublished?.(result);
    } catch (error) {
      appendLog(t('logPublishFailed', { error: errorText(error) }));
    } finally {
      setIsPublishing(false);
    }
  }, [appendLog, artifact, baseModel, client, datasetId, errorText, name, onModelPublished, t]);

  const test = useCallback(async () => {
    if (!published || !testPrompt.trim()) return;
    setTestOutput(t('testing'));
    try {
      const result = await client.testPublishedEvermindModel(published.slug, testPrompt.trim());
      setTestOutput(result.choices?.[0]?.message?.content || t('modelReturnedNoText'));
    } catch (error) {
      setTestOutput(errorText(error));
    }
  }, [client, published, testPrompt, t, errorText]);

  const benchmark = useCallback(async () => {
    if (!published || benchmarkCorpus.trim().length < BENCHMARK_MIN_CHARS) return;
    setBenchmarkOutput(t('benchmarking'));
    try {
      const result = await client.benchmarkPublishedModel(published.slug, benchmarkCorpus.trim());
      setBenchmarkOutput(t('benchmarkResult', {
        perplexity: result.perplexity.toFixed(3),
        top1: (result.top1Accuracy * 100).toFixed(1),
        topK: result.topK,
        topKAccuracy: (result.topKAccuracy * 100).toFixed(1),
        tokensPerSecond: result.tokensPerSecond?.toFixed(1) ?? '—',
      }));
    } catch (error) { setBenchmarkOutput(errorText(error)); }
  }, [benchmarkCorpus, client, published, t, errorText]);

  const rollback = useCallback(async () => {
    if (!published || !rollbackTarget) return;
    try {
      const result = await client.rollbackPublishedEvermindModel(published.slug, { targetSlug: rollbackTarget });
      appendLog(t('logRolledBack', { ref: published.ref, target: result.activeBaseModel, token: result.rollbackToken }));
      setBenchmarkOutput(t('rollbackBenchmarkNotice'));
    } catch (error) { appendLog(t('logRollbackFailed', { error: errorText(error) })); }
  }, [appendLog, client, published, rollbackTarget, t, errorText]);

  const size = formatBytes(artifact.evermindPackage.byteLength);
  const params = fmt.number(artifact.trainableParams);
  return (
    <div className="rounded p-2 space-y-2" style={{ border: '1px solid var(--success-border)', background: 'var(--success-bg)' }}>
      <div className="text-xs" style={{ color: 'var(--success-text)' }}>
        {t(artifact.rung === 'lora' ? 'runnablePackageReady' : 'runnableModelReady', { size, params })}
      </div>
      <input value={name} onChange={(event) => setName(event.target.value)} aria-label={t('publishedModelNameAria')} className="ui-input" />
      <Button type="button" variant="primary" size="sm" block onClick={() => void publish()} disabled={isPublishing || !name.trim() || !datasetId || !developerGate.allowed} title={developerGate.hint}>
        {isPublishing ? t('publishing') : published ? t('publishNewVersion') : t('publishCallableModel')}
      </Button>
      {!datasetId && <div className="text-xs" style={{ color: 'var(--warning-text)' }}>{t('publishNeedsDataset')}</div>}
      {published && (
        <div className="space-y-2">
          <div className="text-xs break-all" style={{ color: 'var(--success-text)' }}>{t('callableAs')} <code>{published.ref}</code></div>
          <textarea value={testPrompt} onChange={(event) => setTestPrompt(event.target.value)} aria-label={t('testPromptAria')} rows={2} className="ui-input ui-textarea text-xs" />
          <Button type="button" size="sm" block onClick={() => void test()}>{t('testPublishedRuntime')}</Button>
          {testOutput && <pre className="whitespace-pre-wrap rounded p-2 text-xs" style={OUTPUT_STYLE}>{testOutput}</pre>}
          <textarea value={benchmarkCorpus} onChange={(event) => setBenchmarkCorpus(event.target.value)} aria-label={t('benchmarkCorpusAria')} rows={3} className="ui-input ui-textarea text-xs" />
          <Button type="button" size="sm" block onClick={() => void benchmark()} disabled={benchmarkCorpus.trim().length < BENCHMARK_MIN_CHARS}>{t('benchmarkPublishedPackage')}</Button>
          {benchmarkOutput && <div className="rounded p-2 text-xs" style={OUTPUT_STYLE}>{benchmarkOutput}</div>}
          {versions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <div className="min-w-0 flex-1">
                <Select value={rollbackTarget} onChange={(event) => setRollbackTarget(event.target.value)} aria-label={t('rollbackVersionAria')} className="ui-input">
                  <option value="">{t('choosePriorPackage')}</option>
                  {versions.map((model) => <option key={model.slug} value={model.slug}>{model.name}</option>)}
                </Select>
              </div>
              <Button type="button" size="sm" variant="danger" disabled={!rollbackTarget || !developerGate.allowed} title={developerGate.hint} onClick={() => void rollback()}>{t('rollBack')}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
