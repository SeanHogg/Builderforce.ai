/**
 * What a model trained without a workspace offers in place of publishing: the runnable
 * `.evermind` package, saved to this computer through the host.
 */
import { useState } from 'react';
import { formatBytes } from '@builderforce/format-bytes';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { BrowserTrainedArtifact } from '../../engine/protocol';

export function SaveModelSection({ artifact }: { artifact: BrowserTrainedArtifact }) {
  const t = useStudioT('aiTraining');
  const container = useStudioT('modelStudio.container');
  const { files, format, ui: { Button } } = useStudioHost();
  const [failed, setFailed] = useState(false);
  async function save() {
    setFailed(false);
    try {
      await files.saveBlob(new Blob([artifact.evermindPackage], { type: 'application/octet-stream' }), 'model.evermind');
    } catch {
      setFailed(true);
    }
  }
  return (
    <div className="rounded p-2 space-y-2" style={{ border: '1px solid var(--success-border)', background: 'var(--success-bg)' }}>
      <div className="text-xs" style={{ color: 'var(--success-text)' }}>
        {t(artifact.rung === 'lora' ? 'runnablePackageReady' : 'runnableModelReady', {
          size: formatBytes(artifact.evermindPackage.byteLength), params: format.number(artifact.trainableParams),
        })}
      </div>
      <Button type="button" variant="primary" size="sm" block onClick={() => void save()}>{container('model')}</Button>
      {failed && <p role="alert" className="text-xs">{container('saveFailed')}</p>}
    </div>
  );
}
