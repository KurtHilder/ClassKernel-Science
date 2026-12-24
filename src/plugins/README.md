# Tools (plugins)

Each teaching tool on the site is a **plugin**: a folder here, listed in
`registry.ts`, shown on the front page under its group and opened at its own
address (`…/#/<id>`).

Teachers only ever see the word **tool**. "Plugin" is the name in the code, as
it is in ClassKernel, so a tool can move between the two unchanged.

## The shape of a plugin

**An ordinary React view, compiled into the site and loaded on demand.** It gets
the site's stylesheet, the site's store (toasts, dialogs) and the save helper.

## Writing one

Put it in `src/plugins/<your-plugin>/` and export a default component that takes
no props:

```tsx
export default function MyTool() {
  return <div className="panel">…</div>;
}
```

Conventions worth keeping to:

- **Split the logic out of the component.** The graph paper keeps its geometry
  in `drawing.ts`, the plotter its fitting in `plot.ts`, the motion builder its
  kinematics in `motion.ts` — with only the UI in the `.tsx`, so the maths is
  unit-tested in Node without a browser. It also lets a test assert the physics
  rather than the pixels: the motion graphs are checked by differentiating the
  position numerically and integrating the velocity back.
- **Reach for the shared modules** before writing your own: `png.ts` turns a
  canvas into a 300 dpi PNG tagged so Word inserts it at its true size,
  `numbers.ts` writes values the way a South African classroom does (decimal
  comma, significant figures, superscript exponents), and
  `shared/FlipDigits.tsx` is the split-flap display the timer and the clock
  share.
- **A tool that reads a phone's sensors** builds on `shared/SensorKit.tsx`:
  `useSensor` asks the browser's permission inside the tap (as an iPhone
  insists), keeps the screen awake and says when no readings come;
  `SensorLayout` puts a QR code of the tool's address beside it on a laptop
  (`shared/qr.ts`, drawn by the uqr package) and folds it away on a phone; and
  `StartStop` and `SensorMessage` are its button and its problems. The readings
  themselves come from `shared/sensors.ts` (motion, compass heading, smoothing),
  and `shared/timeGraph.ts` draws a quantity against time, live and for saving.
  Its browser tests feed it made-up readings with `e2e/sensorFeeds.ts`.
- **Check it on a phone.** Add its id to `ALL_TOOLS` in `e2e/fixtures.ts`, and the phone tests check that it fits
  a 320-pixel screen. Phone-only layout goes in `src/tools/phone.css` (by the tool's class names), not in the
  tool's own stylesheet, so the tool stays the same as in ClassKernel. A simulation is also laid out for every
  screen by `src/tools/simulations.css` (and checked by `e2e/screens.e2e.ts`): add its classes there.
- **Explain its settings in grey notes** (`<p className="muted sim-note">`, or the tool's own note class) under the
  setting they explain, and add the tool's id to `EXPLAINED_TOOLS` in `src/tools/explanations.tsx`: the header's
  **Explanations** switch then hides them for a teacher who knows the tool. A note that reports something the
  teacher did belongs elsewhere, or needs an exception in `explanations.css`.
- **Don't let two files differ only in case.** `GraphPaper.tsx` beside a
  `graphPaper.ts` builds here and fails on Windows, where they are the same
  name. A test in `registry.test.ts` guards the whole of `src/` against it.
- **Use the site's classes** — `panel`, `row`, `muted`, `primary`, `small` — so
  the tool looks like the rest of the site rather than a foreign page.
- **Styles of your own go in a `.css` beside the view**, imported from it
  (`import "./clock.css"`). Vite puts it in the plugin's chunk, so it costs
  nothing until the plugin is opened. Prefix the class names with the plugin's.
- **What someone types is kept with `useKept`** (`shared/useKept.ts`), not
  `useState`: `useKept("plot-data", "readings", BLANK_ROWS)`. It survives **Back**
  and a reload, and is gone when the tab is closed. Give the tool a **Reset**
  button, and add the tool to `e2e/kept.e2e.ts`.
- **State that must outlive the screen goes in a store.** A plugin's view
  unmounts when the teacher goes back to the front page, taking its `useState` with it. The
  test timer and the stopwatch keep theirs in a small zustand store in their own
  folder (`timerStore.ts`, `stopwatchStore.ts`), so a countdown or a timing
  carries on in the background. Store timestamps rather than counting ticks —
  the elapsed time is then worked out from `Date.now()` and can't drift.

## Registering it

Add an entry to `PLUGINS` in `registry.ts`:

```ts
{
  id: "graph-paper",              // stable — it is the tool's address, …/#/graph-paper
  name: "Graph Paper",
  tagline: "Printable axes and grids",  // a short phrase that fits on one line, no full stop
  description: "…what it does, and what it saves.",
  icon: "grid_on",                // a Material Symbol from components/Icon.tsx
  load: () => import("./graph-paper/GraphPaper").then((m) => m.default),
}
```

That is the whole registration. `load` is a dynamic import, so each plugin sits
in its own chunk and costs nothing until it is opened.

Never change an `id` after release: it is the tool's address, so a rename
breaks every bookmark and shared link to it (and, in ClassKernel, switches the
tool off on every computer that had it on).

## Saving files

Use the host helper. It hands the file to the browser as a download (nothing is
uploaded), and it never throws:

```ts
import { savePluginFile } from "../host";

const outcome = await savePluginFile({
  name: "graph_paper_10x8.png",   // suggested file name
  extension: "png",               // for the dialog's file filter
  label: "PNG image",             // human name for that filter
  bytes,                          // Uint8Array
});
// outcome.ok      → true when the file was written
// outcome.message → "Downloaded …", or the error
```

## What the site does around your view

- **Lazy loading** with a "Loading …" fallback while the chunk arrives.
- **An error boundary** per plugin: a crash shows a message inside the pane
  instead of blanking the page mid-lesson.
- **The top bar**: a back arrow to the front page, the tool's group and its
  name. Your component gets the rest of the pane; it is laid out with
  `height: 100%` available, so a two-column tool can fill it.
- **Show to class**: `enterFullscreen()` and `restoreWindow()` in
  `src/lib/teachingWindow.ts` put the page in and out of full screen.

## Where the pieces live

| File | What it does |
| --- | --- |
| `registry.ts` | The catalogue: one manifest per plugin. |
| `host.ts` | The save helper (a browser download). |
| `png.ts` | Canvas → 300 dpi PNG, and the millimetre conversion. |
| `numbers.ts` | Classroom number formatting. |
| `scale.ts` | Axis scales on round values, and their tick labels. |
| `shared/FlipDigits.tsx` | The split-flap digits the timer and the clock share (styles in `shared/flip-digits.css`). |
| `shared/canvas.ts` | Sizing a canvas to its box, the print canvas, lines, arrows, text with subscripts, and a seeded random-number generator — for the simulations (collisions, photoelectric effect, reaction rates). |
| `shared/graph.ts` | Graph axes the way a paper draws them (arrows, the x-axis through zero, labels with units) and plotting on them. |
| `shared/DecimalInput.tsx` | The number box every tool uses: a decimal comma or point, spaces between thousands, and a value over the limit pulled into range. |
| `shared/StepField.tsx` | The same box between a − and a + button, for the figure tools. |
| `shared/SimControls.tsx` | The simulations' number fields (decimal comma, optional slider) and memo layout; styles and the shared two-pane layout in `shared/sim-controls.css`. |
| `shared/TimeControls.tsx`, `shared/timeSteps.ts` | This site's own: the time under a simulation's pictures, to choose a moment (a step back, a slider, a step on, the step size; the ← and → keys) and the step arithmetic — for the collisions, the magnet drop and the trampoline (styles in `shared/time-controls.css`). |
| `shared/tool-layout.css` | The two-pane layout the assessment tools and the noise meter share: controls left, sheet right. A new tool that uses it adds its classes to each list there, and its root and controls classes to the phone lists in `src/styles.css` (search for `.graph-paper,`), or the two panes won't stack on a phone. |
| `question-variants/docx.ts` | A small Word (.docx) writer: headings, numbered paragraphs with the marks on the right, tables and page breaks, zipped without compression (the zip's CRC comes from `png.ts`). No library, so it adds nothing to the other tools' download. |
| `question-variants/expr.ts` | A safe formula reader for the question variants (decimal commas, ×, ÷, powers, trig in degrees, the data sheet's constants): it parses, never `eval`s. |
| `src/components/TimerMini.tsx`, `NoiseMini.tsx` | The test timer's and noise meter's corner pop-ups, the pieces outside the plugin pane. |
| `src/components/PluginView.tsx` | Lazy loading and the error boundary. |
| `src/tools/ToolsHome.tsx` | The front page, listing the tools by group. |
| `src/tools/ToolsApp.tsx` | The page around a tool: the top bar and the addresses. |
