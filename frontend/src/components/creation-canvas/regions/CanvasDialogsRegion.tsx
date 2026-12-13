import { useCallback } from 'react';
import { useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasChat } from '../canvasChatContext';
import { useCanvasSessionControls } from '../chrome/canvasSessionContext';
import { CanvasAccountGateDialog } from '../stage/CanvasAccountGateDialog';
import { CanvasObjectPickerHost } from '../stage/CanvasObjectPickerHost';

/** The dialogs the canvas can raise over the board: the object picker, the app-agent declaration and the account gate. No props. */
export function CanvasDialogsRegion() {
  const { accountGate, setAccountGate, hasAccount, claimingDraft, setClaimingDraft } = useCanvasSessionControls();
  const { objectPicker, setObjectPicker } = useCanvasBoardState();
  const { intake } = useCanvasActions();
  const { agentDeclaration } = useCanvasChat();
  const closeAccountGate = useCallback(() => setAccountGate(null), [setAccountGate]);
  return <>
    <CanvasObjectPickerHost objectPicker={objectPicker} setObjectPicker={setObjectPicker} onPick={intake.pickObject} />
    {agentDeclaration.panel}
    <CanvasAccountGateDialog gate={accountGate} onClose={closeAccountGate} hasAccount={hasAccount} claimingDraft={claimingDraft} setClaimingDraft={setClaimingDraft} />
  </>;
}
