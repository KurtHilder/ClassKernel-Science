import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "../../components/Icon";
import Segmented from "../../components/Segmented";
import { prefersReducedMotion } from "../../lib/motion";
import { enterFullscreen, restoreWindow } from "../../lib/teachingWindow";
import { formatFixed, formatNumber } from "../numbers";
import DecimalInput from "../shared/DecimalInput";
import { keep } from "../shared/useKept";
import TeacherMode, { TeacherButton, TeacherReadout, TeacherSlider } from "../shared/TeacherMode";
import { usePhone } from "../shared/usePhone";
import Apparatus from "./Apparatus";
import PhGraph from "./PhGraph";
import {
  INDICATORS,
  SOLUTES,
  Setup,
  Solute,
  concentrationFromPH,
  concentrationText,
  equivalencePoints,
  equivalenceRelation,
  indicatorById,
  indicatorColour,
  pHAfter,
  soluteById,
  suitableIndicators,
  volumeText,
} from "./chemistry";
import { titrationLine } from "./teacher";
import { BURETTE_CAPACITY, useTitration } from "./titrationStore";
import { CONCORDANT_WITHIN, concordance, flaskConcentrationFrom, titreVolume } from "./titres";
import "../shared/tool-layout.css";
import "./titration.css";

const KINDS: Array<{ kind: Solute["kind"]; label: string }> = [
  { kind: "strong acid", label: "Strong acids" },
  { kind: "weak acid", label: "Weak acids" },
  { kind: "strong base", label: "Strong bases" },
  { kind: "weak base", label: "Weak bases" },
  { kind: "neutral", label: "Other" },
];

function SoluteSelect({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {KINDS.map((k) => (
        <optgroup key={k.kind} label={k.label}>
          {SOLUTES.filter((s) => s.kind === k.kind).map((s) => (
            <option key={s.id} value={s.id}>
              {s.formula} — {s.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** What a volume added changes. */
const ADDING = ["added", "ph", "h3o", "oh"];

/** A number the teacher types: concentration or volume, with the decimal comma and a sensible floor. */
function NumberInput({ value, onChange, min, max, label, width = 90 }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string; width?: number }) {
  return <DecimalInput label={label} value={value} onChange={onChange} min={min} max={max} width={width} />;
}

/**
 * Titration simulator: a burette over a flask, any of the usual acids and
 * bases in either, an indicator, and the pH curve drawn as the titrant runs
 * in. Everything comes from the charge balance in titration.ts, so weak,
 * strong and polyprotic cases all behave.
 */
export default function Titration() {
  const t = useTitration();
  useEffect(() => keep("ph-curves", "titration", { ...t, tapOpen: false, drops: 0 }), [t]);
  const [customVolume, setCustomVolume] = useState(0.5);
  const [classView, setClassView] = useState(false);
  // Teacher mode's Question mode: the pH, the concentrations, the equivalence and the line are hidden.
  const [question, setQuestion] = useState(false);
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const phone = usePhone();

  const setup: Setup = useMemo(
    () => ({
      burette: { solute: soluteById(t.buretteSolute), concentration: t.buretteConcentration },
      flask: { solute: soluteById(t.flaskSolute), concentration: t.flaskConcentration, volume: t.flaskVolume },
    }),
    [t.buretteSolute, t.buretteConcentration, t.flaskSolute, t.flaskConcentration, t.flaskVolume],
  );

  // The flask is swirled as the titrant runs in, as it is at the bench, so it always shows its mixed colour.
  const pH = useMemo(() => pHAfter(setup, t.added), [setup, t.added]);
  const equivalence = useMemo(() => equivalencePoints(setup), [setup]);
  const indicator = t.indicator && t.indicator !== "universal" ? indicatorById(t.indicator) ?? null : null;
  const colour = indicatorColour(t.indicator, pH);
  const flaskVolume = t.flaskVolume + t.added;
  const reveal = !t.hideFlaskConcentration;

  // The tap: run titrant in while it is open.
  useEffect(() => {
    if (!t.tapOpen) return;
    let last = performance.now();
    const interval = setInterval(() => {
      const now = performance.now();
      const { add, tapRate } = useTitration.getState();
      // By the time that has really passed, on a slow computer too; but a hidden page doesn't empty the burette unseen.
      add(tapRate * Math.min(0.25, (now - last) / 1000));
      last = now;
    }, 50);
    return () => clearInterval(interval);
  }, [t.tapOpen]);

  // Teacher mode owns the screen (and Escape); Close hands it back.
  const openClassView = () => {
    setClassView(true);
    void enterFullscreen();
  };
  const closeClassView = useCallback(() => {
    setClassView(false);
    void restoreWindow();
  }, []);
  const classViewRef = useRef(classView);
  classViewRef.current = classView;
  useEffect(() => () => void (classViewRef.current && restoreWindow()), []);

  const burette = setup.burette.solute;
  const flask = setup.flask.solute;
  const solubilityWarning = [setup.burette, setup.flask]
    .filter((p) => p.solute.solubility !== undefined && p.concentration > p.solute.solubility)
    .map((p) => `${p.solute.formula} only dissolves to about ${concentrationText(p.solute.solubility!)}; at ${concentrationText(p.concentration)} it would be a suspension. The simulation treats it as dissolved.`);
  const empty = t.added >= BURETTE_CAPACITY - t.startReading - 1e-9;
  const reading = t.startReading + t.added;
  const conc = concordance(t.titres);
  const fromTitre = conc.average === null ? null : flaskConcentrationFrom(setup, conc.average);

  const addButtons = (
    <div className="ti-add">
      {[0.05, 0.5, 1, 5].map((v) => (
        <TeacherButton key={v} affects={ADDING} className="small" disabled={empty} onClick={() => t.add(v)} title={v === 0.05 ? "One drop" : undefined}>
          +{formatFixed(v, 2)}
        </TeacherButton>
      ))}
      <span className="ti-custom">
        <NumberInput label="Volume to add in cm³" value={customVolume} onChange={setCustomVolume} min={0.01} max={BURETTE_CAPACITY} width={70} />
        <TeacherButton affects={ADDING} className="small" disabled={empty} onClick={() => t.add(customVolume)}>
          Add cm³
        </TeacherButton>
      </span>
    </div>
  );

  const runButtons = (
    <div className="row ti-run">
      <button className={t.tapOpen ? "" : "primary"} disabled={empty} onClick={() => t.set({ tapOpen: !t.tapOpen })}>
        <Icon name={t.tapOpen ? "stop_circle" : "play_arrow"} size={20} /> {t.tapOpen ? "Close tap" : "Open tap"}
      </button>
      <button onClick={() => t.record(pH)}>
        <Icon name="note_add" size={20} /> Record
      </button>
    </div>
  );

  const tapRate = (
    <Segmented
      small
      label="Flow rate"
      options={[
        { value: 0.25, label: "Drops" },
        { value: 1, label: "Slow" },
        { value: 4, label: "Fast" },
      ]}
      value={t.tapRate}
      onChange={(v) => t.set({ tapRate: v })}
    />
  );
  const indicatorSelect = (className?: string) => (
    <select className={className} value={t.indicator ?? ""} onChange={(e) => t.set({ indicator: e.target.value || null })} aria-label="Indicator">
      <option value="">None</option>
      <option value="universal">Universal indicator</option>
      {INDICATORS.map((i) => (
        <option key={i.id} value={i.id}>
          {i.name} ({formatNumber(i.low, 1)}–{formatNumber(i.high, 1)})
        </option>
      ))}
    </select>
  );
  const apparatus = (big: boolean) => (
    <Apparatus
      added={reading}
      flaskVolume={flaskVolume}
      colour={colour}
      dropKey={t.drops}
      flowing={t.tapOpen}
      reducedMotion={reducedMotion}
      tapLabel={t.tapOpen ? "open" : "closed"}
      big={big}
      phone={phone}
    />
  );
  const graph = (big: boolean, hide: boolean) => (
    <PhGraph
      setup={setup}
      added={t.added}
      currentPH={pH}
      showWhole={t.showWholeCurve && !hide}
      equivalence={reveal && !hide ? equivalence : null}
      indicator={indicator}
      readings={t.readings}
      big={big}
      phone={phone}
    />
  );

  if (classView) {
    const shown = (v: string) => (question ? "?" : v);
    const big = (v: string, unit?: string) => (
      <>
        {v}
        {unit && <small> {unit}</small>}
      </>
    );
    // "1,0 × 10⁻⁷ mol·dm⁻³": the number big, its unit small.
    const conc = (pHValue: number) => {
      const text = concentrationFromPH(pHValue).replace(" mol·dm⁻³", "");
      return question ? "?" : <span className="ti-sci">{big(text, "mol·dm⁻³")}</span>;
    };
    const readoutList: TeacherReadout[] = [
      { id: "added", label: "Volume added", value: big(formatFixed(t.added, 2), "cm³") },
      { id: "ph", label: "pH", value: shown(formatFixed(pH, 2)) },
      { id: "h3o", label: "[H₃O⁺]", value: conc(pH) },
      { id: "oh", label: "[OH⁻]", value: conc(14 - pH) },
    ];
    const changes = ["ph", "h3o", "oh"];
    return (
      <TeacherMode
        tool="ph-curves"
        title="pH Curves"
        picture={
          <div className="ti-tm">
            <div className="ti-tm-row">
              <div className="ti-tm-apparatus">{apparatus(true)}</div>
              <div className="ti-tm-graph">{graph(true, question)}</div>
            </div>
          </div>
        }
        readouts={readoutList}
        now={question ? null : titrationLine(setup, t.added, pH, t.indicator, reveal)}
        onClose={closeClassView}
        bar={
          <>
            <button className={t.tapOpen ? "" : "primary"} disabled={empty} onClick={() => t.set({ tapOpen: !t.tapOpen })}>
              <Icon name={t.tapOpen ? "stop_circle" : "play_arrow"} size={20} /> {t.tapOpen ? "Close tap" : "Open tap"}
            </button>
            <button onClick={() => t.record(pH)}>
              <Icon name="note_add" size={20} /> Record
            </button>
            <button onClick={t.reset} title="Refill the burette and start the same titration again">
              <Icon name="restart_alt" size={20} /> Refill &amp; restart
            </button>
            <button onClick={() => setQuestion(!question)}>
              <Icon name={question ? "visibility" : "quiz"} size={20} /> {question ? "Show the answers" : "Question mode"}
            </button>
          </>
        }
        controls={
          <>
            {empty && <div className="ti-warn">The burette is empty: refill to carry on.</div>}
            <div className="ti-tm-label">Tap rate</div>
            {tapRate}
            <div className="ti-tm-label">Add a measured volume (cm³)</div>
            {addButtons}
            <div className="ti-tm-label">Indicator</div>
            {indicatorSelect("sim-select")}
            <div className="ti-tm-label">In the flask</div>
            <SoluteSelect label="Solution in the flask" value={t.flaskSolute} onChange={(id) => t.set({ flaskSolute: id, added: 0, readings: [], tapOpen: false })} />
            {reveal && (
              <TeacherSlider
                label="Its concentration"
                unit="mol·dm⁻³"
                value={t.flaskConcentration}
                min={0.01}
                max={Math.max(1, t.flaskConcentration)}
                step={0.01}
                decimals={2}
                affects={changes}
                onChange={(v) => t.set({ flaskConcentration: v })}
              />
            )}
            <TeacherSlider label="Its volume" unit="cm³" value={t.flaskVolume} min={5} max={Math.max(50, t.flaskVolume)} step={1} affects={changes} onChange={(v) => t.set({ flaskVolume: v })} />
            <div className="ti-tm-label">In the burette</div>
            <SoluteSelect label="Solution in the burette" value={t.buretteSolute} onChange={(id) => t.set({ buretteSolute: id, added: 0, readings: [], tapOpen: false })} />
            <TeacherSlider
              label="Its concentration"
              unit="mol·dm⁻³"
              value={t.buretteConcentration}
              min={0.01}
              max={Math.max(1, t.buretteConcentration)}
              step={0.01}
              decimals={2}
              affects={changes}
              onChange={(v) => t.set({ buretteConcentration: v })}
            />
            <label className="sim-check">
              <input type="checkbox" checked={t.hideFlaskConcentration} onChange={(e) => t.set({ hideFlaskConcentration: e.target.checked })} />
              Unknown: hide the flask's concentration and the equivalence
            </label>
            <label className="sim-check">
              <input type="checkbox" checked={t.showWholeCurve} disabled={question} onChange={(e) => t.set({ showWholeCurve: e.target.checked })} />
              Show the whole curve ahead
            </label>
            <div className="row">
              <button className="small" onClick={t.swap}>
                <Icon name="swap_horiz" size={18} /> Swap burette and flask
              </button>
            </div>
          </>
        }
      />
    );
  }

  return (
    <div className="titration">
      <div className="ti-controls">
        <div className="panel">
          {runButtons}
          <div className="row ti-row">
            <span className="ti-label">Tap rate</span>
            {tapRate}
          </div>
          <div className="ti-label" style={{ marginTop: 10 }}>Add a measured volume (cm³)</div>
          {addButtons}
          <div className="row ti-row">
            <button onClick={t.reset} title="Refill the burette and start the same titration again">
              <Icon name="restart_alt" size={20} /> Refill &amp; restart
            </button>
            <button onClick={openClassView} title="Teacher mode: the flask and the pH curve big, with big readings and controls">
              <Icon name="co_present" size={20} /> Show to class
            </button>
          </div>
        </div>

        <div className="panel">
          <h3>Titres</h3>
          <p className="muted ti-note">
            A rough titration first, then accurate ones until two agree within {formatFixed(CONCORDANT_WITHIN, 2)} cm³. Run to the end point, record, then start the
            next with a fresh flask and the burette refilled near zero.
          </p>
          <div className="row ti-row">
            <button onClick={t.recordTitre} disabled={t.added <= 0}>
              <Icon name="note_add" size={20} /> Record the titre
            </button>
            <button onClick={t.nextTitration} title="A fresh flask of the same solution, and the burette refilled to a reading near zero">
              <Icon name="restart_alt" size={20} /> Next titration
            </button>
          </div>
          {t.titres.length > 0 && (
            <div className="table-scroll">
              <table className="data ti-titres">
                <thead>
                  <tr>
                    <th>Titration</th>
                    {t.titres.map((_, i) => (
                      <th key={i} className="ti-num">
                        {i === 0 ? "Rough" : i}
                        {conc.concordant.includes(i) && (
                          <span className="ti-tick" title="Concordant" aria-label="concordant">
                            {" "}
                            ✓
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Final reading (cm³)</td>
                    {t.titres.map((x, i) => (
                      <td key={i} className="ti-num">
                        {formatFixed(x.final, 2)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Initial reading (cm³)</td>
                    {t.titres.map((x, i) => (
                      <td key={i} className="ti-num">
                        {formatFixed(x.initial, 2)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row">Titre (cm³)</th>
                    {t.titres.map((x, i) => (
                      <td key={i} className="ti-num">
                        <b>{formatFixed(titreVolume(x), 2)}</b>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {t.titres.length > 0 && (
            <p className="ti-note">
              {conc.average === null
                ? t.titres.length === 1
                  ? "That was the rough titration: it shows roughly where the end point is. Now do accurate ones, adding drop by drop near it."
                  : `No two accurate titres agree within ${formatFixed(CONCORDANT_WITHIN, 2)} cm³ yet: do another.`
                : `Average of the concordant titres: ${formatFixed(conc.average, 2)} cm³`}
            </p>
          )}
          {t.titres.length > 0 && (
            <div className="row ti-row">
              <button className="small" onClick={() => t.removeTitre(t.titres.length - 1)}>
                Remove the last titre
              </button>
              <button className="small" onClick={t.clearTitres}>
                Clear the titres
              </button>
            </div>
          )}
        </div>

        <div className="panel">
          <h3>In the burette</h3>
          <div className="ti-field">
            <SoluteSelect label="Solution in the burette" value={t.buretteSolute} onChange={(id) => t.set({ buretteSolute: id, added: 0, readings: [], tapOpen: false })} />
          </div>
          <div className="ti-field">
            <span className="ti-label">Concentration</span>
            <NumberInput label="Burette concentration in mol per dm³" value={t.buretteConcentration} onChange={(v) => t.set({ buretteConcentration: v })} min={0.0001} max={5} />
            <span className="muted">mol·dm⁻³</span>
          </div>
          <p className="muted ti-note">{burette.notes}</p>
        </div>

        <div className="panel">
          <h3>In the flask</h3>
          <div className="ti-field">
            <SoluteSelect label="Solution in the flask" value={t.flaskSolute} onChange={(id) => t.set({ flaskSolute: id, added: 0, readings: [], tapOpen: false })} />
          </div>
          <div className="ti-field">
            <span className="ti-label">Concentration</span>
            <NumberInput label="Flask concentration in mol per dm³" value={t.flaskConcentration} onChange={(v) => t.set({ flaskConcentration: v })} min={0.0001} max={5} />
            <span className="muted">mol·dm⁻³</span>
          </div>
          <div className="ti-field">
            <span className="ti-label">Volume</span>
            <NumberInput label="Flask volume in cm³" value={t.flaskVolume} onChange={(v) => t.set({ flaskVolume: v })} min={1} max={100} />
            <span className="muted">cm³</span>
          </div>
          <label className="ti-check">
            <input type="checkbox" checked={t.hideFlaskConcentration} onChange={(e) => t.set({ hideFlaskConcentration: e.target.checked })} />
            Unknown: hide this concentration and the equivalence volumes
          </label>
          <div className="row">
            <button className="small" onClick={t.swap}>
              <Icon name="swap_horiz" size={18} /> Swap burette and flask
            </button>
          </div>
          <p className="muted ti-note">{flask.notes}</p>
        </div>

        <div className="panel">
          <h3>Indicator</h3>
          <div className="ti-field">
            {indicatorSelect()}
          </div>
          {indicator && (
            <p className="muted ti-note">
              Changes from <strong>{indicator.acidName}</strong> below pH {formatNumber(indicator.low, 1)} to <strong>{indicator.baseName}</strong> above pH {formatNumber(indicator.high, 1)}.
            </p>
          )}
          <label className="ti-check">
            <input type="checkbox" checked={t.showWholeCurve} onChange={(e) => t.set({ showWholeCurve: e.target.checked })} />
            Show the whole curve ahead of the titration
          </label>
        </div>
      </div>

      <div className="ti-main" tabIndex={0} role="region" aria-label="Pictures and results">
        <div className="ti-bench">
          <div className="ti-apparatus-box">
            {apparatus(false)}
          </div>
          <div className="ti-graph-box">
            {graph(false, false)}
            <div className="ti-readouts">
              <div className="ti-readout">
                <span className="ti-readout-label">Burette reading</span>
                <span className="ti-readout-value">{volumeText(reading)}</span>
              </div>
              <div className="ti-readout">
                <span className="ti-readout-label">pH</span>
                <span className="ti-readout-value">{formatFixed(pH, 2)}</span>
              </div>
              <div className="ti-readout">
                <span className="ti-readout-label">[H₃O⁺]</span>
                <span className="ti-readout-value small-value">{concentrationFromPH(pH)}</span>
              </div>
              <div className="ti-readout">
                <span className="ti-readout-label">[OH⁻]</span>
                <span className="ti-readout-value small-value">{concentrationFromPH(14 - pH)}</span>
              </div>
              <div className="ti-readout">
                <span className="ti-readout-label">In the flask</span>
                <span className="ti-readout-value small-value">{volumeText(flaskVolume, 1)}</span>
              </div>
            </div>
            {empty && <div className="ti-warn">The burette is empty: refill to carry on.</div>}
          </div>
        </div>

        <div className="panel ti-memo">
          <h3>The memo</h3>
          <dl className="ti-facts">
            <dt>Set-up</dt>
            <dd>
              {volumeText(t.flaskVolume, 1)} of {reveal ? concentrationText(t.flaskConcentration) : "an unknown concentration of"} {flask.formula} in the flask; {concentrationText(t.buretteConcentration)} {burette.formula} in the burette
              {t.indicator ? `; ${t.indicator === "universal" ? "universal indicator" : indicator?.name}` : "; no indicator"}.
            </dd>
            <dt>Mole ratio</dt>
            <dd>{equivalenceRelation(setup)}</dd>
            {reveal && equivalence.length > 0 && (
              <>
                <dt>Equivalence</dt>
                <dd>
                  {equivalence.map((e) => (
                    <div key={e.step}>
                      {equivalence.length > 1 ? `Step ${e.step}: ` : ""}
                      {volumeText(e.volume)} of {burette.formula}
                      {e.volume > BURETTE_CAPACITY ? " (more than the burette holds)" : ""}, pH {formatFixed(e.pH, 2)} at equivalence
                      {suitableIndicators(e.pH).length ? ` — ${suitableIndicators(e.pH).map((i) => i.name).join(", ")} would show it` : " — no indicator here changes near this pH"}.
                    </div>
                  ))}
                </dd>
              </>
            )}
            {!reveal && (
              <>
                <dt>Equivalence</dt>
                <dd className="muted">Hidden: the class finds it from the colour change and works the concentration out.</dd>
              </>
            )}
            {conc.average !== null && fromTitre !== null && (
              <>
                <dt>From the titres</dt>
                <dd>
                  Average of the concordant titres ({conc.concordant.map((i) => `titration ${i}`).join(", ")}): {formatFixed(conc.average, 2)} cm³.
                  <br />
                  c({flask.formula}) = c({burette.formula}) × V × {burette.equivalents} ÷ ({flask.equivalents} × V({flask.formula})) = {formatNumber(t.buretteConcentration, 4)} ×{" "}
                  {formatFixed(conc.average, 2)} × {burette.equivalents} ÷ ({flask.equivalents} × {formatNumber(t.flaskVolume, 2)}) ={" "}
                  <b>{formatNumber(Number(fromTitre.toPrecision(3)), 4)} mol·dm⁻³</b>
                  {reveal ? ` (made up as ${concentrationText(t.flaskConcentration)})` : ""}. The rough titre is left out of the average.
                </dd>
              </>
            )}
            {solubilityWarning.map((w, i) => (
              <div className="ti-warn ti-span" key={i}>
                {w}
              </div>
            ))}
            {t.readings.length > 0 && (
              <>
                <dt>Readings</dt>
                <dd>
                  <table className="data ti-readings">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Burette (cm³)</th>
                        <th>pH</th>
                        <th>
                          <span className="sr-only">Remove</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.readings.map((r, i) => (
                        <tr key={i}>
                          <td className="muted">{i + 1}</td>
                          <td>{formatFixed(r.volume, 2)}</td>
                          <td>{formatFixed(r.pH, 2)}</td>
                          <td>
                            <button className="small icon-only danger" title="Remove this reading" aria-label="Remove this reading" onClick={() => t.removeReading(i)}>
                              <Icon name="close" size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>
    </div>
  );
}
