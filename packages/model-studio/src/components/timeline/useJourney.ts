/**
 * The timeline's data: the journeys a person can pick (every trace id an artifact or a training
 * job carries), the spans of the picked journey, and the spans of the previous artifact of the
 * same lineage for the comparison. Every read goes through the host client; a failed read is
 * reported in `error`, never shown as an empty journey.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudioHost } from '../../host/ModelStudioHost';
import type { ModelArtifactView } from '../../client';
import { buildJourneyTimeline, previousArtifactOf, type JourneyTimeline } from './journeyTimeline';

export interface JourneyChoice {
  traceId: string;
  /** The artifact the journey produced, when it produced one. */
  artifact: ModelArtifactView | null;
  createdAt: string;
}

export function useJourneyChoices(projectId: number | string | undefined, given?: readonly ModelArtifactView[]) {
  const { client, errorText } = useStudioHost();
  const [artifacts, setArtifacts] = useState<readonly ModelArtifactView[] | null>(given ?? null);
  const [jobTraces, setJobTraces] = useState<Array<{ traceId: string; createdAt: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  // A caller often passes a fresh array each render; the effect re-reads only when the artifacts change.
  const givenRef = useRef(given);
  givenRef.current = given;
  const givenKey = given?.map((a) => a.id).join('\u0000');

  useEffect(() => {
    let live = true;
    const current = givenRef.current;
    const artifactRead = current ? Promise.resolve(current) : client.listArtifacts();
    const jobRead = projectId === undefined ? Promise.resolve([]) : client.listTrainingJobs(projectId);
    Promise.all([artifactRead, jobRead])
      .then(([list, jobs]) => {
        if (!live) return;
        setArtifacts(list);
        setJobTraces(jobs.filter((j) => !!j.trace_id).map((j) => ({ traceId: j.trace_id!, createdAt: j.created_at })));
      })
      .catch((e: unknown) => {
        if (!live) return;
        setArtifacts([]);
        setError(errorText(e));
      });
    return () => { live = false; };
  }, [client, errorText, projectId, givenKey]);

  const choices: JourneyChoice[] = useMemo(() => {
    const byTrace = new Map<string, JourneyChoice>();
    for (const a of artifacts ?? []) if (a.traceId) byTrace.set(a.traceId, { traceId: a.traceId, artifact: a, createdAt: a.createdAt });
    for (const j of jobTraces) if (!byTrace.has(j.traceId)) byTrace.set(j.traceId, { traceId: j.traceId, artifact: null, createdAt: j.createdAt });
    return [...byTrace.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [artifacts, jobTraces]);

  return { choices, artifacts: artifacts ?? [], loading: artifacts === null, error };
}

export function useJourney(traceId: string | null, artifacts: readonly ModelArtifactView[]) {
  const { client, errorText } = useStudioHost();
  const [current, setCurrent] = useState<JourneyTimeline | null>(null);
  const [previous, setPrevious] = useState<JourneyTimeline | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const artifact = useMemo(() => artifacts.find((a) => a.traceId === traceId) ?? null, [artifacts, traceId]);
  const previousArtifact = useMemo(() => (artifact ? previousArtifactOf(artifacts, artifact) : null), [artifacts, artifact]);
  const previousTrace = previousArtifact?.traceId ?? null;

  useEffect(() => {
    if (!traceId) {
      setCurrent(null);
      setPrevious(null);
      return undefined;
    }
    let live = true;
    setLoading(true);
    setError(null);
    Promise.all([client.journeySpans(traceId), previousTrace ? client.journeySpans(previousTrace) : Promise.resolve(null)])
      .then(([spans, before]) => {
        if (!live) return;
        setCurrent(buildJourneyTimeline(spans));
        setPrevious(before ? buildJourneyTimeline(before) : null);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setCurrent(null);
        setPrevious(null);
        setError(errorText(e));
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [client, errorText, traceId, previousTrace]);

  return { current, previous, previousArtifact, loading, error };
}
