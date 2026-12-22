import { useApp, useAppPick } from "../store/appStore";
import AppDialog from "./AppDialog";
import TimerMini from "./TimerMini";
import NoiseMini from "./NoiseMini";

/** Toast, dialog and the running tools' pop-ups, around whatever the page shows. */
export default function Overlays() {
  const { toast: short, notice } = useAppPick("toast", "notice");
  const toast = short ?? notice;
  return (
    <>
      {/* Always there, so a screen reader reads each message as it appears. */}
      <div className="live-region" role="status">
        {toast && (
          <div className={toast === notice ? "toast toast-notice" : "toast"}>
            {toast.message}
            {toast.actionLabel && (
              <span className="toast-actions">
                <button
                  className="toast-action"
                  onClick={() => {
                    toast.onAction?.();
                    useApp.setState({ notice: null });
                  }}
                >
                  {toast.actionLabel}
                </button>
                <button className="toast-action" onClick={() => useApp.setState({ notice: null })}>
                  Not now
                </button>
              </span>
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
