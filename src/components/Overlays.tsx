import { useApp, useAppPick } from "../store/appStore";
import AppDialog from "./AppDialog";
import TimerMini from "./TimerMini";
import NoiseMini from "./NoiseMini";

/** Toast, dialog and the running tools' pop-ups, around whatever the page shows. */
export default function Overlays() {
  const { toast } = useAppPick("toast");
  return (
    <>
      {/* Always there, so a screen reader reads each message as it appears. */}
      <div className="live-region" role="status">
        {toast && (
          <div className="toast">
            {toast.message}
            {toast.actionLabel && (
              <button
                className="toast-action"
                onClick={() => {
                  toast.onAction?.();
                  useApp.setState({ toast: null });
                }}
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
      {/* The running tools' pop-ups, stacked in the bottom-right corner. */}
      <div className="mini-stack no-print">
        <NoiseMini />
        <TimerMini />
      </div>
      <AppDialog />
    </>
  );
}
