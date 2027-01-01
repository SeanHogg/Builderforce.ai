import { useCallback } from 'react';
import { useCanvasViewSlice } from '../canvasBoardSlices';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';

/** Show the answer beside the board without changing the saved dock preference. */
export function useOpenBrainOnSend() {
  const { phoneViewport } = useCanvasViewSlice();
  const { setBrainDock } = useSessionDockSlice();
  const hosted = useHostWorldPorts() !== null;
  return useCallback(() => {
    if (phoneViewport || hosted) return;
    setBrainDock((current) => (current.open ? current : { ...current, open: true }));
  }, [phoneViewport, hosted, setBrainDock]);
}
