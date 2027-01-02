// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import type { ReactNode } from 'react';
import { CodePane } from '@/components/CodePane';
import { EvermindStudioPanel } from '@/components/EvermindStudioPanel';
import { WebModelStudio } from '@/components/model-studio/WebModelStudio';
import { ChecksControl } from './ChecksControl';
import { DatabasePanel } from './database/DatabasePanel';
import { PaneLayer } from './PaneLayer';
import { PreviewPane } from './PreviewPane';
import { previewFramingFor } from './usePreviewChrome';
import { RunStatusItem } from './RunStatusItem';
import { VoiceOutput } from './VoiceOutput';
import { WorkspaceBottomPanel } from './WorkspaceBottomPanel';
import { hasRunnableEntry } from './useAutoRun';
import type { BuilderWorkspaceState } from './useBuilderWorkspace';

/**
 * The workspace's centre: the live preview, code and data for an app, or the studio
 * panel for the types that are not apps — plus the Terminal / Output / Problems panel.
 *
 * Shared by both layouts (Studio's and the canvas App surface's), so what the centre
 * shows for a project type is decided once. `overlay` is the layout's own floating
 * control, drawn over the centre (Studio's "Ask AI" for types with no docked Brain).
 */
export function WorkspaceCenter({ ws, hidden = false, overlay, statusExtra, onOpenAgents, hosted = false }: {
  ws: BuilderWorkspaceState;
  /** Hidden rather than unmounted on a narrow screen, so a running preview survives a trip to another pane. */
  hidden?: boolean;
  overlay?: ReactNode;
  /** The layout's own fact on the status bar, before the Terminal toggle (the canvas: the Brain's model line). */
  statusExtra?: ReactNode;
  onOpenAgents?: () => void;
  /** The layout draws the preview toolbar, the run state and the Problems / Terminal toggles itself (the canvas: the object panel's header and foot), so the pane draws no toolbar and the closed bottom bar is not drawn. */
  hosted?: boolean;
}) {
  const { modalityDef, editor, runner, store, storageProjectId } = ws;
  const codePane = (
    <CodePane
      openFiles={editor.openFiles}
      activeFile={editor.activeFile}
      fileContents={ws.fileContents}
      onTabSelect={editor.setActiveFile}
      onTabClose={editor.closeTab}
      onChange={editor.editActiveFile}
      ydoc={ws.ydoc}
      projectId={store.id}
    />
  );
  const framing = previewFramingFor(modalityDef);
  // The phone hand-off is a QR of the PUBLISHED build, which only a durable project has.
  const canOpenDevicePanel = ws.durable && (modalityDef.center === 'device' || modalityDef.enableMobilePreview);

  return (
    <div style={{ display: hidden ? 'none' : 'flex', flexDirection: 'column', flex: 1, minWidth: 0, overflow: 'hidden', position: 'relative' }}>
      {overlay}
      {modalityDef.center === 'voice' ? (
        <VoiceOutput result={ws.voice.result} audioUrl={ws.voice.audioUrl} busy={ws.voice.busy} unavailable={ws.voice.unavailable} />
      ) : modalityDef.center === 'evermind' || modalityDef.center === 'finetune' ? (
        editor.activeFile || storageProjectId === null ? codePane : (
          <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
            {modalityDef.center === 'evermind' ? (
              <EvermindStudioPanel projectId={storageProjectId} />
            ) : (
              <WebModelStudio projectId={storageProjectId} initialTab="overview" files={ws.files} onGoToTab={ws.openRail} onOpenFile={editor.openFile} />
            )}
          </div>
        )
      ) : (
        <>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
            <PaneLayer active={ws.centerView === 'preview'} style={{ display: 'flex', flexDirection: 'column' }}>
              <PreviewPane
                projectId={store.id}
                projectName={ws.name}
                url={runner.previewUrl}
                phase={runner.previewPhase}
                step={runner.step}
                hasAgents={runner.hasAgents}
                onOpenAgents={onOpenAgents}
                runnable={hasRunnableEntry(ws.files)}
                elsewhere={ws.elsewhere}
                stopped={runner.stopped}
                onRestart={() => { void runner.run(); }}
                onOpenVersions={ws.rightTabs.includes('versions') ? () => ws.openRail('versions') : undefined}
                versions={ws.rightTabs.includes('versions') ? ws.versions : undefined}
                edit={ws.edit}
                framing={framing}
                chrome={ws.previewChrome}
                hostedToolbar={hosted}
                onOpenDevicePanel={canOpenDevicePanel ? () => ws.setDevicePanelOpen(true) : undefined}
              />
            </PaneLayer>
            <PaneLayer active={ws.centerView === 'code'} style={{ display: 'flex', flexDirection: 'column' }}>
              {codePane}
            </PaneLayer>
            {/* Database — mounted only while open, so it re-reads each time it is shown */}
            {ws.centerView === 'database' && storageProjectId !== null && (
              <PaneLayer active>
                <DatabasePanel projectId={storageProjectId} />
              </PaneLayer>
            )}
          </div>

          <WorkspaceBottomPanel
            problemsHosted={hosted}
            barHosted={hosted}
            projectId={store.id}
            onTerminalReady={ws.logs.onTerminalReady}
            onTerminalInput={ws.handleTerminalInput}
            summary={<RunStatusItem phase={runner.phase} />}
            trailing={statusExtra}
            tools={modalityDef.showChecks ? (
              <ChecksControl
                results={runner.checkResults}
                checking={runner.isChecking}
                disabled={runner.phase === 'starting'}
                onCheck={() => { void runner.check(); }}
                gate={runner.gateRunOnChecks}
                onGateChange={runner.setGateRunOnChecks}
              />
            ) : undefined}
          />
        </>
      )}
    </div>
  );
}
