/**
 * The Build dataset panel's state and its ONE build call. The picker lists the API's registered
 * sources (`client.listDatasetSources`, which falls back to the known set) and the host's own
 * sources (`host.datasetSources`: VSIX Teach recordings and the like). Both build through
 * `client.buildDataset`; a host source's rows travel as a `canvas-import` build (`rowsBuildRequest`).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TrainMethod } from '@builderforce/model-artifact';
import { useStudioHost } from '../../host/ModelStudioHost';
import { rowsBuildRequest, type BuildDatasetRequest, type BuiltDataset } from '../../client';
import { HOST_ONLY_SOURCE_IDS, sourceOptions, type SourceOptionValue } from './datasetSourceFields';

/** One picker entry: an API source (built from typed options) or a host source (built from its rows). */
export type PickerSource =
  | { key: string; kind: 'api'; id: string }
  | { key: string; kind: 'host'; id: string; label: string; description?: string };

export const DEFAULT_EVAL_RATIO = 0.1;

export function useDatasetBuild(projectId: number | string) {
  const host = useStudioHost();
  const { client, errorText } = host;
  const [apiSourceIds, setApiSourceIds] = useState<string[] | null>(null);
  const [requested, setSelected] = useState('');
  const [name, setName] = useState('');
  const [method, setMethod] = useState<TrainMethod>('lora');
  const [evalRatio, setEvalRatio] = useState(DEFAULT_EVAL_RATIO);
  const [values, setValues] = useState<Record<string, SourceOptionValue | undefined>>({});
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [built, setBuilt] = useState<BuiltDataset | null>(null);

  useEffect(() => {
    let live = true;
    client.listDatasetSources()
      .then((sources) => { if (live) setApiSourceIds(sources.map((s) => s.id)); })
      .catch((e: unknown) => {
        if (!live) return;
        // Reported: the picker still offers the host sources, and the reason is shown.
        setApiSourceIds([]);
        setError(errorText(e));
      });
    return () => { live = false; };
  }, [client, errorText]);

  const sources: PickerSource[] = useMemo(() => [
    ...(apiSourceIds ?? []).filter((id) => !HOST_ONLY_SOURCE_IDS.has(id)).map((id): PickerSource => ({ key: `api:${id}`, kind: 'api', id })),
    ...(host.datasetSources ?? []).map((s): PickerSource => ({ key: `host:${s.id}`, kind: 'host', id: s.id, label: s.label, ...(s.description ? { description: s.description } : {}) })),
  ], [apiSourceIds, host.datasetSources]);

  // The picker displays its first option immediately, so the button must use it on the same render.
  const source = sources.find((s) => s.key === requested) ?? sources[0] ?? null;
  const selected = source?.key ?? '';

  const setValue = useCallback((key: string, value: SourceOptionValue | undefined) => setValues((prev) => ({ ...prev, [key]: value })), []);

  const requestFor = useCallback(async (picked: PickerSource): Promise<BuildDatasetRequest> => {
    const trimmedName = name.trim();
    const common = { ...(trimmedName ? { name: trimmedName } : {}), method, evalRatio };
    if (picked.kind === 'api') return { projectId, source: picked.id, ...common, options: sourceOptions(picked.id, values) };
    const hostSource = (host.datasetSources ?? []).find((s) => s.id === picked.id);
    if (!hostSource) throw new Error(`Unknown dataset source ${picked.id}`);
    const rows = await hostSource.loadRows();
    return { ...rowsBuildRequest(projectId, trimmedName || hostSource.label, rows), method, evalRatio };
  }, [projectId, name, method, evalRatio, values, host.datasetSources]);

  const build = useCallback(async (): Promise<BuiltDataset | null> => {
    if (!source) return null;
    setBuilding(true);
    setError(null);
    setBuilt(null);
    try {
      const result = await client.buildDataset(await requestFor(source));
      setBuilt(result);
      return result;
    } catch (e) {
      setError(errorText(e) || String(e));
      return null;
    } finally {
      setBuilding(false);
    }
  }, [source, client, requestFor, errorText]);

  return {
    sources, loading: apiSourceIds === null, selected, setSelected, source,
    name, setName, method, setMethod, evalRatio, setEvalRatio, values, setValue,
    building, error, built, build,
  };
}

export type DatasetBuildState = ReturnType<typeof useDatasetBuild>;

/** The split counts of a build, when its manifest carries them. */
export function builtCounts(dataset: BuiltDataset): { rows: number; trainRows: number; evalRows: number; incompleteSplit: boolean } | null {
  const manifest = dataset.manifest as { rows?: unknown; trainRows?: unknown; evalRows?: unknown; evalRatio?: unknown } | undefined;
  if (!manifest || typeof manifest.rows !== 'number') return null;
  const incompleteSplit = manifest.rows > 0 && Number(manifest.evalRatio) > 0 &&
    (manifest.trainRows === 0 || manifest.evalRows === 0);
  return { rows: manifest.rows, incompleteSplit, trainRows: Number(manifest.trainRows ?? 0), evalRows: Number(manifest.evalRows ?? 0) };
}
