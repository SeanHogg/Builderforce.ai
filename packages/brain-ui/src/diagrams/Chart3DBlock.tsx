import { useEffect, useMemo, useRef, useState } from 'react';
import { buildChart3dScene, disposeGroup } from './chart3dScene';
import { parseChart3dSpec, type Chart3dSpec } from './chartSpec';
import { DiagramCard, FenceFallback } from './DiagramCard';
import { resolveCssColor, useHostTheme } from './hostTheme';
import { resolveDiagramLabels, type DiagramLabels } from './labels';
import { loadThree as defaultLoadThree, type LoadThree } from './loaders';
import { webglAvailable } from './webglProbe';

/** The data as a table — the view when WebGL is unavailable. */
function DataTable({ spec }: { spec: Chart3dSpec }) {
  const head = spec.type === 'scatter3d' ? [spec.x ?? 'x', spec.y ?? 'y', spec.z ?? 'z'] : ['#', ...spec.data[0]!.map((_, i) => String(i + 1))];
  return (
    <div className="bf-chart3d__table">
      <table>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {spec.data.map((row, r) => (
            <tr key={r}>{spec.type === 'scatter3d' ? null : <th>{r + 1}</th>}{row.map((v, c) => <td key={c}>{v}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type View = { kind: 'loading' } | { kind: 'ready' } | { kind: 'nowebgl' } | { kind: 'failed'; error: string };

/**
 * A `chart3d` fence: a WebGL scene drawn with three.js (loaded lazily, in an effect), rotated by a
 * pointer drag (or the arrow keys). It renders on demand — never an animation loop and never an
 * auto-spin, so `prefers-reduced-motion` needs nothing further. Without WebGL it shows the data as a
 * table; on a parse or render failure it shows the reason and the source.
 */
export function Chart3DBlock({ code, labels, loadThree = defaultLoadThree }: { code: string; labels?: Partial<DiagramLabels>; loadThree?: LoadThree }) {
  const lab = useMemo(() => resolveDiagramLabels(labels), [labels]);
  const parsed = useMemo(() => parseChart3dSpec(code), [code]);
  const theme = useHostTheme();
  const hostRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ kind: 'loading' });
  // A new (fixed) spec starts over: a previous failure must not stick to it. Reset DURING render, because a failed view
  // unmounts the stage host, so the effect below would find no host and never run again.
  const [viewFor, setViewFor] = useState(parsed);
  if (viewFor !== parsed) { setViewFor(parsed); setView({ kind: 'loading' }); }

  useEffect(() => {
    if (!parsed.ok) return;
    const host = hostRef.current;
    if (!host) return;
    if (!webglAvailable()) { setView({ kind: 'nowebgl' }); return; }
    let cancelled = false;
    let cleanup = () => {};
    (async () => {
      // Held outside the try so a throw AFTER the renderer exists still releases its GPU context.
      let created: { dispose(): void; forceContextLoss?(): void; domElement: HTMLCanvasElement } | undefined;
      let createdScene: Parameters<typeof disposeGroup>[0] | undefined;
      try {
        const THREE = await loadThree();
        if (cancelled) return;
        const colors = {
          series: resolveCssColor(host, 'var(--bf-chart-1, var(--vscode-charts-blue, #3b82f6))', '#3b82f6'),
          axis: resolveCssColor(host, 'var(--bf-text-muted, #8a8a8a)', '#8a8a8a'),
        };
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        created = renderer;
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        const scene = new THREE.Scene();
        createdScene = scene;
        scene.add(new THREE.AmbientLight(0xffffff, 1.2));
        const light = new THREE.DirectionalLight(0xffffff, 2);
        light.position.set(2, 4, 3);
        scene.add(light);
        const group = buildChart3dScene(THREE, parsed.spec, colors);
        scene.add(group);
        const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
        const canvas = renderer.domElement;
        canvas.style.display = 'block';
        canvas.style.touchAction = 'none';
        host.appendChild(canvas);

        let yaw = 0.7;
        let pitch = 0.5;
        const draw = () => {
          camera.position.set(Math.sin(yaw) * Math.cos(pitch) * 6, Math.sin(pitch) * 6, Math.cos(yaw) * Math.cos(pitch) * 6);
          camera.lookAt(0, 0, 0);
          renderer.render(scene, camera);
        };
        const size = () => {
          const w = Math.max(120, host.clientWidth || 360);
          const h = Math.min(320, Math.max(200, Math.round(w * 0.7)));
          renderer.setSize(w, h, true);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          draw();
        };
        size();

        let drag: { x: number; y: number } | null = null;
        const rotate = (dx: number, dy: number) => {
          yaw -= dx * 0.01;
          pitch = Math.max(-1.4, Math.min(1.4, pitch + dy * 0.01));
          draw();
        };
        const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); };
        const move = (e: PointerEvent) => { if (!drag) return; rotate(e.clientX - drag.x, e.clientY - drag.y); drag = { x: e.clientX, y: e.clientY }; };
        const up = () => { drag = null; };
        const key = (e: KeyboardEvent) => {
          const step = 12;
          const d = e.key === 'ArrowLeft' ? [-step, 0] : e.key === 'ArrowRight' ? [step, 0] : e.key === 'ArrowUp' ? [0, -step] : e.key === 'ArrowDown' ? [0, step] : null;
          if (!d) return;
          e.preventDefault();
          rotate(d[0]!, d[1]!);
        };
        canvas.addEventListener('pointerdown', down);
        canvas.addEventListener('pointermove', move);
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', up);
        canvas.tabIndex = 0;
        canvas.addEventListener('keydown', key);
        const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(size);
        ro?.observe(host);

        cleanup = () => {
          ro?.disconnect();
          canvas.removeEventListener('pointerdown', down);
          canvas.removeEventListener('pointermove', move);
          canvas.removeEventListener('pointerup', up);
          canvas.removeEventListener('pointercancel', up);
          canvas.removeEventListener('keydown', key);
          disposeGroup(scene);
          renderer.dispose();
          renderer.forceContextLoss?.();
          canvas.remove();
        };
        setView({ kind: 'ready' });
      } catch (e) {
        // Whatever was built before the throw is released here (the effect's cleanup was never assigned): scene, renderer, context, canvas.
        console.error('[chart3d] the scene could not be drawn:', e);
        try {
          if (createdScene) disposeGroup(createdScene);
          created?.dispose();
          created?.forceContextLoss?.();
          created?.domElement.remove();
        } catch (releaseError) {
          console.error('[chart3d] releasing the renderer after a failed draw also failed:', releaseError);
        }
        if (!cancelled) setView({ kind: 'failed', error: e instanceof Error ? e.message.split('\n')[0]! : String(e) });
      }
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [parsed, loadThree, theme]);

  if (!parsed.ok) return <FenceFallback code={code} error={parsed.error} labels={lab} />;
  if (view.kind === 'failed') return <FenceFallback code={code} error={view.error} labels={lab} />;
  const spec = parsed.spec;
  const axes = [spec.x && `x: ${spec.x}`, spec.y && `y: ${spec.y}`, spec.z && `z: ${spec.z}`].filter(Boolean).join(' · ');
  return (
    <DiagramCard kind={lab.kindChart3d} title={spec.title} code={code} labels={lab}>
      {view.kind === 'nowebgl' ? (
        <>
          <p className="bf-diagram__loading">{lab.noWebgl}</p>
          <DataTable spec={spec} />
        </>
      ) : (
        <div role="img" aria-label={spec.title ?? lab.kindChart3d} className="bf-chart3d">
          <div ref={hostRef} className="bf-chart3d__stage" />
          {view.kind === 'loading' && <span className="bf-diagram__loading">{lab.rendering}</span>}
          <div className="bf-chart3d__hint">{[axes, lab.dragToRotate].filter(Boolean).join(' — ')}</div>
        </div>
      )}
    </DiagramCard>
  );
}
