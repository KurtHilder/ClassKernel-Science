import { useMemo, useState } from "react";
import { useAppPick } from "../../store/appStore";
import { savePluginFile } from "../host";
import DecimalInput from "../shared/DecimalInput";
import { useKept } from "../shared/useKept";
import Icon from "../../components/Icon";
import { CONSTANTS } from "./expr";
import { makeDocx } from "./docx";
import {
  Answer,
  Block,
  DEFAULT_EXAMPLE,
  DEFAULT_VARIANTS,
  EXAMPLES,
  MAX_VERSIONS,
  MIN_VERSIONS,
  ROUNDINGS,
  Rounding,
  Template,
  VariantSettings,
  Variable,
  blanksIn,
  buildDocument,
  check,
  exampleById,
  fileNameFor,
  fromExample,
  makeVersions,
  scriptRuns,
} from "./variants";
import "../shared/tool-layout.css";
import "./question-variants.css";

/** Text with _x subscripts and ^x superscripts, as HTML. */
function Scripted({ text }: { text: string }) {
  return (
    <>
      {scriptRuns(text).map((r, i) => (r.script === "sub" ? <sub key={i}>{r.text}</sub> : r.script === "sup" ? <sup key={i}>{r.text}</sup> : <span key={i}>{r.text}</span>))}
    </>
  );
}

/** The document on screen, from the same blocks as the Word file. */
function Preview({ blocks }: { blocks: Block[] }) {
  return (
    <div className="qv-paper">
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "heading":
            return b.level === 1 ? (
              <h2 key={i}>
                <Scripted text={b.text} />
              </h2>
            ) : (
              <h3 key={i}>
                <Scripted text={b.text} />
              </h3>
            );
          case "para":
            return (
              <p key={i} className={`qv-para ${b.number ? "numbered" : ""} ${b.bold ? "bold" : ""}`}>
                {b.number && <span className="qv-num">{b.number}</span>}
                <span className="qv-text">
                  <Scripted text={b.text} />
                </span>
                {b.marks && <span className="qv-marks">{b.marks}</span>}
              </p>
            );
          case "table":
            return (
              <table key={i} className="qv-table">
                <thead>
                  <tr>
                    {b.rows[0].map((c, k) => (
                      <th key={k}>
                        <Scripted text={c} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.slice(1).map((r, j) => (
                    <tr key={j}>
                      {r.map((c, k) => (
                        <td key={k}>
                          <Scripted text={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          case "pagebreak":
            return (
              <div key={i} className="qv-break" aria-hidden>
                <span>new page</span>
              </div>
            );
        }
      })}
    </div>
  );
}

const newVariable = (taken: string[]): Variable => {
  const name = ["x", "y", "z", "p", "q", "r"].find((n) => !taken.includes(n)) ?? `n${taken.length + 1}`;
  return { name, min: 1, max: 10, step: 1, unit: "" };
};

/**
 * Question variants: one calculation question with blanks for its numbers,
 * made into as many versions as a test needs, each with its answers worked
 * out, downloaded as a Word document with a memo.
 */
export default function QuestionVariants() {
  const { showToast } = useAppPick("showToast");
  const [s, setS] = useKept<VariantSettings>("question-variants", "work", DEFAULT_VARIANTS);
  const [example, setExample] = useKept("question-variants", "example", DEFAULT_EXAMPLE, (id) => !!exampleById(String(id)));
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const t = s.template;
  const setT = (patch: Partial<Template>) => setS((prev) => ({ ...prev, template: { ...prev.template, ...patch } }));
  const setVar = (i: number, patch: Partial<Variable>) => setT({ variables: t.variables.map((v, j) => (j === i ? { ...v, ...patch } : v)) });
  const setAns = (i: number, patch: Partial<Answer>) => setT({ answers: t.answers.map((a, j) => (j === i ? { ...a, ...patch } : a)) });

  const { problems } = useMemo(() => check(t), [t]);
  const versions = useMemo(() => (problems.length ? [] : makeVersions(t, s.count, s.seed)), [t, s.count, s.seed, problems.length]);
  const blocks = useMemo(() => (versions.length ? buildDocument(s, versions) : []), [s, versions]);
  const broken = versions.filter((v) => v.broken).map((v) => v.letter);
  // Blanks in the question with no number of that name yet, offered as one-tap additions.
  const missing = blanksIn(t.text).filter((b) => !t.variables.some((v) => v.name.trim() === b) && !t.answers.some((a) => a.symbol.trim() === b));

  const load = (id: string) => {
    setExample(id);
    setS((prev) => ({ ...prev, template: fromExample(id) }));
  };

  const download = async () => {
    if (!blocks.length) return;
    setBusy(true);
    setStatus("Making the document…");
    try {
      const bytes = makeDocx(blocks, t.title.trim() || "Question variants");
      const name = fileNameFor(s);
      const outcome = await savePluginFile({ name, extension: "docx", label: "Word document", bytes });
      setStatus(outcome.message);
      if (outcome.ok) showToast(`Saved ${name}`);
    } catch (e) {
      console.error("Question variants download failed", e);
      setStatus(`Could not make the document: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="question-variants">
      <div className="qv-controls">
        <div className="panel">
          <div className="row">
            <button className="primary grow" disabled={busy || !blocks.length} onClick={() => void download()}>
              {busy ? "Making…" : "Download Word document…"}
            </button>
            <button onClick={() => setS((prev) => ({ ...prev, seed: Math.floor(Math.random() * 1e9) }))} disabled={!blocks.length} title="Draw new numbers for every version">
              New numbers
            </button>
          </div>
          {status && <div className="qv-status muted">{status}</div>}
          {problems.length > 0 && (
            <ul className="qv-problems" role="alert">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          {broken.length > 0 && (
            <p className="qv-problems" role="alert">
              No numbers in the ranges give answers that can all be worked out for version{broken.length > 1 ? "s" : ""} {broken.join(", ")}. Check the ranges and the formulas.
            </p>
          )}
          {!problems.length && !broken.length && (
            <p className="muted qv-note tail">
              {s.count} versions, each with its own numbers, then the memo: a table of every version's numbers and answers, and
              the working for each.
            </p>
          )}
        </div>

        <div className="panel">
          <h3>Start from</h3>
          <div className="row qv-start">
            <select className="grow" aria-label="Example" value={example} onChange={(e) => load(e.target.value)}>
              {EXAMPLES.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <button onClick={() => load(example)}>Reset</button>
          </div>
          <p className="muted qv-note tail">
            Choosing an example replaces the question below; <b>Reset</b> puts this one back. What you type stays until
            you close this tab.
          </p>
        </div>

        <div className="panel">
          <h3>The question</h3>
          <label className="qv-field">
            <span className="qv-field-label">Title</span>
            <input value={t.title} placeholder="e.g. Question 3" onChange={(e) => setT({ title: e.target.value })} />
          </label>
          <textarea className="qv-text-input" aria-label="The question" rows={9} value={t.text} onChange={(e) => setT({ text: e.target.value })} />
          <p className="muted qv-note tail">
            Put <code>{"{m}"}</code> where a number goes. One line per paragraph; a line starting <code>3.1</code> keeps its
            number at the margin, and <code>(3)</code> at the end goes to the right. <code>CO_2</code> for a subscript,{" "}
            <code>10^3</code> for a power.
          </p>
        </div>

        <div className="panel">
          <h3>The numbers</h3>
          <table className="data qv-vars">
            <thead>
              <tr>
                <th>Name</th>
                <th>From</th>
                <th>To</th>
                <th>Step</th>
                <th>Unit</th>
                <th style={{ width: 34 }}>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {t.variables.map((v, i) => (
                <tr key={i}>
                  <td>
                    <input aria-label={`Number ${i + 1}: name`} value={v.name} onChange={(e) => setVar(i, { name: e.target.value })} />
                  </td>
                  <td>
                    <DecimalInput label={`${v.name || `Number ${i + 1}`}: from`} value={v.min} decimals={4} onChange={(n) => setVar(i, { min: n })} />
                  </td>
                  <td>
                    <DecimalInput label={`${v.name || `Number ${i + 1}`}: to`} value={v.max} decimals={4} onChange={(n) => setVar(i, { max: n })} />
                  </td>
                  <td>
                    <DecimalInput label={`${v.name || `Number ${i + 1}`}: step`} value={v.step} min={0} decimals={4} onChange={(n) => setVar(i, { step: n })} />
                  </td>
                  <td>
                    <input aria-label={`${v.name || `Number ${i + 1}`}: unit`} value={v.unit} onChange={(e) => setVar(i, { unit: e.target.value })} />
                  </td>
                  <td>
                    <button className="small icon-only danger" title="Remove this number" aria-label={`Remove ${v.name || `number ${i + 1}`}`} onClick={() => setT({ variables: t.variables.filter((_, j) => j !== i) })}>
                      <Icon name="close" size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row qv-row">
            <button className="small" onClick={() => setT({ variables: [...t.variables, newVariable(t.variables.map((v) => v.name))] })}>
              + Number
            </button>
            {missing.map((b) => (
              <button key={b} className="small" onClick={() => setT({ variables: [...t.variables, { ...newVariable([]), name: b }] })}>
                + {"{"}
                {b}
                {"}"}
              </button>
            ))}
          </div>
          <p className="muted qv-note tail">
            Each version takes a value from “from” to “to” in steps, shown with as many decimals as the step (a step of 0,5
            gives 4,0 and 4,5).
          </p>
        </div>

        <div className="panel">
          <h3>The answers</h3>
          {t.answers.map((a, i) => (
            <div className="qv-answer" key={i}>
              <div className="qv-answer-row">
                <input className="qv-label" aria-label={`Answer ${i + 1}: question number`} placeholder="3.1" value={a.label} onChange={(e) => setAns(i, { label: e.target.value })} />
                <input className="qv-symbol" aria-label={`Answer ${i + 1}: symbol`} placeholder="a" value={a.symbol} onChange={(e) => setAns(i, { symbol: e.target.value })} />
                <span className="muted">=</span>
                <input className="qv-formula" aria-label={`Answer ${i + 1}: formula`} placeholder="F / m" value={a.formula} onChange={(e) => setAns(i, { formula: e.target.value })} />
                <button className="small icon-only danger" title="Remove this answer" aria-label={`Remove answer ${i + 1}`} onClick={() => setT({ answers: t.answers.filter((_, j) => j !== i) })}>
                  <Icon name="close" size={18} />
                </button>
              </div>
              <div className="qv-answer-row">
                <input className="qv-unit" aria-label={`Answer ${i + 1}: unit`} placeholder="unit" value={a.unit} onChange={(e) => setAns(i, { unit: e.target.value })} />
                <select aria-label={`Answer ${i + 1}: rounding`} value={a.rounding} onChange={(e) => setAns(i, { rounding: e.target.value as Rounding })}>
                  {ROUNDINGS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
          <div className="row qv-row">
            <button className="small" onClick={() => setT({ answers: [...t.answers, { label: "", symbol: "", formula: "", unit: "", rounding: "dp2" }] })}>
              + Answer
            </button>
          </div>
          <p className="muted qv-note tail">
            Write each formula with the numbers' names: <code>F / m</code>, <code>0,5 m v^2</code>,{" "}
            <code>sqrt(2 g h)</code>, <code>F cos(30)</code> (angles in degrees). A later answer can use an earlier one by its
            symbol. Constants: {Object.keys(CONSTANTS).filter((k) => k !== "π").join(", ")}, as on the data sheet.
          </p>
        </div>

        <div className="panel">
          <h3>The versions</h3>
          <label className="qv-field">
            <span className="qv-field-label">How many</span>
            <span className="qv-number">
              <button className="small" aria-label="Fewer versions" onClick={() => setS((prev) => ({ ...prev, count: Math.max(MIN_VERSIONS, prev.count - 1) }))}>
                −
              </button>
              <DecimalInput label="How many versions" value={s.count} min={MIN_VERSIONS} max={MAX_VERSIONS} decimals={0} onChange={(n) => setS((prev) => ({ ...prev, count: Math.round(n) }))} />
              <button className="small" aria-label="More versions" onClick={() => setS((prev) => ({ ...prev, count: Math.min(MAX_VERSIONS, prev.count + 1) }))}>
                +
              </button>
            </span>
          </label>
          <label className="qv-check">
            <input type="checkbox" checked={s.pagePerVersion} onChange={(e) => setS((prev) => ({ ...prev, pagePerVersion: e.target.checked }))} />
            <span>Each version on its own page</span>
          </label>
          <p className="muted qv-note tail">
            The answers are worked out from the unrounded values; the memo shows them rounded as you chose.
          </p>
        </div>
      </div>

      <div className="qv-preview">
        {blocks.length ? (
          <Preview blocks={blocks} />
        ) : (
          <div className="qv-empty muted">
            <b>Nothing to show yet</b>
            <p>Fix what the list on the left points out, and the versions appear here.</p>
          </div>
        )}
      </div>
    </div>
  );
}
