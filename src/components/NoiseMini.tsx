import { useAppPick } from "../store/appStore";
import { useNoiseMeter } from "../plugins/noise-meter/noiseStore";
import { percentOfLimit, zoneFor } from "../plugins/noise-meter/meter";
import { NOISE_METER_ID } from "../plugins/registry";
import Icon from "./Icon";
import Body from "./MiniBody";

const ZONE_LABEL = { quiet: "Nice and quiet", warn: "Getting close", loud: "Too loud" } as const;

/**
 * The noise meter in miniature: a small card in the bottom-right corner while
 * the meter is listening and the teacher has gone to another tool or the list
 * of tools. It takes the meter's green / amber / red, and flashes red while
 * the alarm is on.
 */
export default function NoiseMini() {
  const { view, activePlugin, openPlugin } = useAppPick("view", "activePlugin", "openPlugin");
  const { running, level, alarm, settings, stop } = useNoiseMeter();
  const onMeterScreen = view === "plugin" && activePlugin === NOISE_METER_ID;
  if (!running || onMeterScreen) return null;

  const zone = level === null ? "quiet" : zoneFor(level, settings.limit);
  const open = () => openPlugin(NOISE_METER_ID);

  return (
    <div
      className={`noise-mini no-print zone-${zone} ${alarm.active ? "alarm" : ""}`}
      role={alarm.active ? "alert" : "status"}
    >
      <Body className="noise-mini-body" onClick={open} title="Open the noise meter">
        <span className="noise-mini-label">
          <Icon name="graphic_eq" size={18} /> {alarm.active ? "Too loud!" : ZONE_LABEL[zone]}
        </span>
        <span className="noise-mini-pct">
          {level === null ? "—" : percentOfLimit(level, settings.limit)}
          <small>%</small>
        </span>
        <span className="noise-mini-sub">
          {level === null ? "—" : Math.round(level)} dB(A) · limit {settings.limit}
        </span>
      </Body>
      <div className="noise-mini-actions">
        <button onClick={stop} title="Stop listening" aria-label="Stop listening">
          <Icon name="mic_off" size={20} />
        </button>
        <button onClick={open} title="Open the noise meter" aria-label="Open the noise meter">
          <Icon name="open_in_full" size={18} />
        </button>
      </div>
    </div>
  );
}
