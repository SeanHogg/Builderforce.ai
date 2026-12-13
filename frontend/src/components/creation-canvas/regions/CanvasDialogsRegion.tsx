import { useCallback } from 'react';
import { useCanvasChatAgentDeclaration } from '../canvasChatContext';
import { useCanvasSessionControls } from '../chrome/canvasSessionContext';
import { CanvasAccountGateDialog } from '../stage/CanvasAccountGateDialog';
import { CanvasObjectPickerHost } from '../stage/CanvasObjectPickerHost';

/** The dialogs the canvas can raise over the board: the object picker, the app-agent declaration and the account gate. No props. */
export function CanvasDialogsRegion() {
  const { accountGate, setAccountGate, hasAccount, claimingDraft, setClaimingDraft } = useCanvasSessionControls();
  const { agentDeclaration } = useCanvasChatAgentDeclaration();
  const closeAccountGate = useCallback(() => setAccountGate(null), [setAccountGate]);
  return <>
    <CanvasObjectPickerHost />
    {agentDeclaration.panel}
    <CanvasAccountGateDialog gate={accountGate} onClose={closeAccountGate} hasAccount={hasAccount} claimingDraft={claimingDraft} setClaimingDraft={setClaimingDraft} />
  </>;
}
