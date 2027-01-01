// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useEffect, useRef, useState } from 'react';
import { registerDiagramDrawer } from '@/lib/diagramDrawing';
import { serializeRenderedSvg } from '@/lib/renderedSvg';
import { DiagramBody } from '../bodies/LazyDiagramBody';
import type { CreationNodeData } from '../types';
import styles from '../styles/stage.module.css';

/** How long a diagram may take to draw (its renderer loads on first use) before it counts as one that cannot be drawn. */
const DRAW_LIMIT_MS = 10_000;
/** The drawing itself: Mermaid's output, or the shared graph renderer's. Never an icon of the card around it. */
const DRAWING = '.mermaid-diagram svg, svg[role="img"]';

interface DrawingJob { id: number; data: CreationNodeData; done(svg: string | null): void }

/** One diagram, drawn by the SAME body its card draws it with, read once its SVG is there. */
function DrawnOnce({ job }: { job: DrawingJob }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) { job.done(null); return undefined; }
    const read = () => {
      const drawing = element.querySelector<SVGSVGElement>(DRAWING);
      if (drawing) job.done(serializeRenderedSvg(drawing));
    };
    const watch = new MutationObserver(read);
    watch.observe(element, { childList: true, subtree: true });
    const limit = window.setTimeout(() => job.done(null), DRAW_LIMIT_MS);
    read();
    return () => { watch.disconnect(); window.clearTimeout(limit); };
  }, [job]);
  return <div ref={host} className={styles.drawingStage} aria-hidden="true" inert><DiagramBody id={`drawing-${job.id}`} data={job.data} /></div>;
}

/**
 * Where a diagram is drawn when it is taken away as an SVG or printed. It stands inside the canvas, so the drawing reads the
 * canvas's palette, and holds nothing until one is asked for (`drawDiagram`).
 */
export function DiagramDrawingStage() {
  const [jobs, setJobs] = useState<readonly DrawingJob[]>([]);
  const next = useRef(0);
  const waiting = useRef(new Map<number, (svg: string | null) => void>());
  useEffect(() => {
    const open = waiting.current;
    const release = registerDiagramDrawer((data) => new Promise((resolve) => {
      const id = next.current++;
      open.set(id, resolve);
      const done = (svg: string | null) => {
        if (!open.delete(id)) return;
        setJobs((current) => current.filter((job) => job.id !== id));
        resolve(svg);
      };
      setJobs((current) => [...current, { id, data, done }]);
    }));
    // A canvas that is closed answers what it still owes, so an export never waits for good.
    return () => { release(); for (const resolve of open.values()) resolve(null); open.clear(); };
  }, []);
  return <>{jobs.map((job) => <DrawnOnce key={job.id} job={job} />)}</>;
}
