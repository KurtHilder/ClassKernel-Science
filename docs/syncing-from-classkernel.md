# Bringing in updates from ClassKernel

[← README](../README.md)

ClassKernel Science is a fork of [J4ckR4bbit/ClassKernel](https://github.com/J4ckR4bbit/ClassKernel) with the desktop
app taken out. New tools and fixes to the tools still arrive there first. This page explains how to merge them in
without bringing the desktop app back.

## What was kept where, and why it matters

The tools sit exactly where ClassKernel keeps them, so a new tool or a fix to one merges in cleanly:

| Kept as in ClassKernel | |
| --- | --- |
| `src/plugins/<tool>/` | Every tool's code, unchanged except for the few lines listed at the end of this section. |
| `src/plugins/registry.ts` | The catalogue. The two class-record tools (dashboards, parent reports) were removed, and the tools renamed (see below). |
| `src/tools/` | The website shell (front page, addresses, search), renamed to ClassKernel Science. |
| `e2e/tools.e2e.ts`, `e2e/tools-site.e2e.ts` | The tools' browser tests, now run against the site. |
| `docs/tools-guide.md` | ClassKernel's `docs/user-guide/09-teaching-tools.md`, moved and reworded for the site. |

These files keep their names and paths, but their contents were cut down to what the tools need. If ClassKernel changes
them, keep **this** version:

`src/store/appStore.ts`, `src/store/theme.ts`, `src/lib/types.ts`, `src/lib/stats.ts`, `src/lib/time.ts`,
`src/lib/theme.ts`, `src/lib/teachingWindow.ts`, `src/plugins/host.ts`, `src/components/Overlays.tsx`,
`src/components/PluginView.tsx`, `src/components/TimerMini.tsx`, `src/components/NoiseMini.tsx`, `src/main.tsx`,
`index.html`, `vite.config.ts`, `package.json`, `playwright.config.ts`, `README.md`, `docs/development.md`,
`.github/workflows/`.

These are ClassKernel Science's own and don't exist in ClassKernel: `src/components/RootBoundary.tsx` (which `main.tsx`
puts around the site), `src/tools/phone.css`, `src/tools/phone.ts`, `src/tools/simulations.css`,
`src/tools/explanations.tsx`, `src/tools/explanations.css`, `src/tools/pwa.ts`, `src/tools/sw.js`,
`src/tools/precache.ts`, `src/tools/analytics.ts`, `src/tools/version.ts`, `public/manifest.webmanifest`,
`public/icons/`, `e2e/phone.e2e.ts`, `e2e/camera.e2e.ts`, `e2e/analytics.e2e.ts`, `e2e/deploy.e2e.ts`, `e2e/screens.e2e.ts`, the step
controls the simulations share (`src/plugins/shared/TimeControls.tsx`, `timeSteps.ts`, `time-controls.css` and
`timeSteps.test.ts`), and the trampoline (`src/plugins/trampoline/`, its entry in `registry.ts` and its tests in
`e2e/tools.e2e.ts`). `phone.css`, `simulations.css` and `explanations.css` work from the tools' class names: if a sync
renames a class they use, the browser tests in `phone.e2e.ts`, `screens.e2e.ts` and `tools-site.e2e.ts` are the ones
that notice.

The noise meter's messages (`src/plugins/noise-meter/noiseStore.ts`, `NoiseMeter.tsx`) were reworded for a browser
rather than the desktop app; keep this version if a sync touches those lines.

The microphone, the phone's sensors and the lock that keeps the screen on go off again when the browser allows them only
after the tool was stopped or left, or when the sound can't be read. The lines that do it are this site's: `turn` and
the `catch` in `src/plugins/pitch-meter/PitchMeter.tsx`, the `catch` in `src/plugins/noise-meter/noiseStore.ts`, `left`
in `src/plugins/shared/SensorKit.tsx`, and `keepScreenOn` in `src/plugins/shared/sensors.ts`. Their tests are *nothing
stays on* in `e2e/sensors.e2e.ts`. If a sync touches those lines, keep them, and run those tests.

A small negative number that rounds to 0 is shown as "0,00", not "-0,00". The line that does it, in `formatFixed` in
`src/plugins/numbers.ts`, is this site's; its test is *drops the minus sign* in `numbers.test.ts`. If a sync touches
that line, keep it, and run that test.

The tools have the site's own names and addresses (December 2026): `name` and `id` in `registry.ts`, such as
**Circuits** at `#/circuits` for ClassKernel's **Circuit builder** at `#/circuit-builder`. `RENAMED_TOOLS` in
`src/tools/routing.ts` forwards the old addresses. Their folders and code keep ClassKernel's names. If a sync touches
a tool's entry in `registry.ts`, keep this version's `id` and `name`; the free tools (`src/tools/access.ts`), the
explanations (`src/tools/explanations.tsx`) and the browser tests go by these. A new tool from ClassKernel keeps its own
name and id until it is given one here. `toolFromHash` in `src/tools/routing.ts` also takes damaged and untidy addresses
(`#/100%`, `#/CIRCUITS/`); keep this version of it.

`src/tools/ToolsApp.tsx` sends a view to the visit counts (`countView`, from `src/tools/analytics.ts`) whenever the
open tool changes; keep that line if a sync touches it. Its three effects that read, follow and write the address are
`useLayoutEffect` here, so that an address changed while the site is opening isn't missed; keep those too.

The collisions and the magnet drop step through their runs a millisecond at a time with the shared step controls. The
lines that do it are this site's: in `src/plugins/collisions/` the step size and `goTo` in `collisionStore.ts`, the
controls and the **Time** reading in `CollisionsView.tsx`, and the sketch's time to three decimals in `drawing.ts`; in
`src/plugins/induction/` the step size in `inductionStore.ts`, and **Pause**, **Carry on**, the controls and the
**Time** reading in `InductionView.tsx`. Their tests are the collisions' *choosing the moment* and the drop's *step it
a millisecond at a time* in `e2e/tools.e2e.ts`. If a sync touches those lines, keep them, and run those tests.

Six simulations draw only when something has changed, not 60 times a second. `src/plugins/shared/useRedraw.ts` does it
and is this site's own, with `e2e/redraw.e2e.ts`; the lines that use it (`redraw`) are in `EnergyTrack.tsx`,
`MotorView.tsx`, `WaveMachine.tsx`, `InductionView.tsx`, and `MolecularShape.tsx` and `GasLaws.tsx`, where
`drawPicture` lets the graph rest while the model turns or the particles move. A new line there that changes the picture
without a render needs a `redraw.mark()`. If a sync touches those lines, keep them, and run those tests.

The test timer counts each phase from the end of the one before, carries on after a reload, and sets its chime up in the
**Start** tap. The lines that do it are this site's: `tick`, `phaseEnds` and `isTimer` in
`src/plugins/test-timer/timer.ts`, everything outside the actions in `timerStore.ts` (with `changed` and `keep` in
them), and `readyChime` in `src/lib/chime.ts`. Their tests are in `timer.test.ts`, and *a phase ends on time however
late the page looks* in `e2e/tools.e2e.ts`. If a sync touches those lines, keep them, and run those tests.

The **Fullscreen** buttons use `src/lib/fullscreen.ts`, and `main.tsx` imports `src/lib/roundRect.ts`, for browsers that
lack a command: an iPhone's, where the button isn't shown, and an older iPad's. Both files are this site's own, with
`e2e/older-browsers.e2e.ts`; the lines that use the first are in `ClockView.tsx`, `StopwatchView.tsx` and
`TestTimer.tsx`, in place of a `toggleFullscreen` of their own. If a sync touches those lines, keep them, and run those
tests.

The inclined plane goes up to 90°, where it is a wall, and an applied force can point straight into it. The lines that
do it are this site's, in `src/plugins/slope/`: `MAX_ANGLE` and `slipAngle` in `slope.ts`; the limits and the tilting in
`SlopeSimulator.tsx`; `pulleyAt`, `onOuterFace`, `side`, `clear`, `arc`, the wall and the mass written `along` the block
in `drawing.ts`; and `sized` and the friction line for no normal force in `memo.ts`. Their tests are *a slope of 90°*
and *looks all the way up to 90°* in `slope.test.ts`, *at 90°* in `examples.test.ts`, `drawing.test.ts`, and *at 90° the
slope is a wall* in `e2e/tools.e2e.ts`. If a sync touches those lines, keep them, and run those tests.

Four drawing faults are repaired on a laptop and in the saved files. The lines that do it are this site's: the place of
the label θ in `drawEndView` (`generator/drawing.ts`); `arrowReach` and `forcesShown` (`slope/drawing.ts`), which
`SlopeSimulator.tsx` passes on; `held` in `drawSketch` (`collisions/drawing.ts`); and `besideCaption`, `CLEAR_MM` and
`measure` (`motion-graph/motion.ts`). Their tests are *on a laptop, in teacher mode and in the saved figure* in
`generator/drawing.test.ts`, *the arrows on the block* in `slope/drawing.test.ts`, *at the picture's edge* in
`collisions/drawing.test.ts` and *the axis's name in a saved figure* in `motion.test.ts`. If a sync touches those lines,
keep them, and run those tests.

On a phone, six tools draw a narrower picture, laid out so that its typical label is at least 9 pixels high. The lines
that do it are this site's: everything with `small`, `SMALL_` or `phone` in `drawing.ts` and in the view of `slope/`,
`collisions/`, `generator/` and `reaction-rates/`, with a rule for 600 pixels at the end of the last three's `.css`;
`forceArrow` in `slope/drawing.ts`; `onPhone` in `motion-graph/motion.ts`; and `phone` in `titration/PhGraph.tsx` and
`Apparatus.tsx`. `both` in `GeneratorView.tsx` also gives the generator the whole width on a tablet. On every screen,
the Inclined Plane's labels keep clear of each other and of the picture's edge (`placesRound`, `choose` and `placeLabel`
in `slope/drawing.ts`), and so do the notes on the pH graph (`titration/notes.ts`). `shared/usePhone.ts`,
`shared/writing.fixture.ts`, `titration/notes.ts` and `e2e/lettering.e2e.ts` exist only here. Their tests are that last
one, *on a phone* in each `drawing.test.ts` and in `motion.test.ts`, *on a laptop* in `slope/drawing.test.ts`, and
`notes.test.ts`. If a sync touches those lines, keep them, and run those tests.

In a window up to 600 pixels wide, these physics tools draw pictures laid out for a phone too: Circuits, Energy on a
Track, DC Motor, Faraday's Law, Photoelectric Effect, Refraction and TIR, and Wave Machine. The lines that do it are
this site's: everything with `small`, `SMALL`, `phone` or `PHONE_` in the drawing and the view of `circuit-builder/`,
`energy-track/`, `motor/`, `induction/`, `photoelectric/`, `refraction/` and `wave-machine/`, with a rule for 600 pixels
in their `.css`. So are these:

- `circuit-builder/`: `phone.ts`, `partNear` in `circuit.ts`, and `seen` and `shape` in `CircuitBuilder.tsx`.
- `energy-track/drawing.ts`: `grabAt` and `fingerReach`.
- `motor/`: `halo`, `around` and `fromArrow` in `drawing.ts`, and `narrow` in `MotorView.tsx`.
- `induction/drawing.ts`: `place` and `axes`.
- `photoelectric/drawing.ts`: *the graphs on a phone*, from `Box` to `drawSmallGraph`. `labeller` there finds each label
  a place where it lies on nothing, and keeps it until a setting changes.
- `refraction/drawing.ts`: `besideArc`, which keeps an angle's name beside its arc, `widthOf`, `wrapped`, `aimAt`,
  which reads the finger's and the mouse's place on every screen, and `onRay`: where a phone's finger aims the ray.
- `wave-machine/`: `sent` in `waveModel.ts`, which counts the waves; and in `drawing.ts` `Place`, which says where the
  rope is, with the laptop's place in `WIDE`, and `dimension`, `numberOf` and `oneWave`.

Their tests are *on a phone* in each `drawing.test.ts`, and `e2e/lettering.e2e.ts`. If a sync touches those lines, keep
them, and run those tests.

Plot Data reads "1 200", a true minus sign and "1,2E-3", outlines a reading that isn't a number, and tells one cell or
one column copied from a spreadsheet from pairs of readings. The lines that do it are this site's: `parseReading`,
`parseReadings` and `hasPairs` in `src/plugins/practical-graph/plot.ts`, `unreadable` and `handlePaste` in
`PracticalGraph.tsx`, and the outline in `practical-graph.css`. Their tests are *one reading* and *pasted readings* in
`plot.test.ts`, and *no reading is dropped without a word* in `e2e/tools.e2e.ts`. If a sync touches those lines, keep
them, and run those tests.

In a window up to 600 pixels wide, these chemistry tools draw pictures laid out for a phone: Chemical Equilibrium,
Particle Model, Molecular Shape, Galvanic Cells, Electrolytic Cells, Limiting Reactants, Gas Laws and Energy Profiles.
The lines that do it are this site's: everything with `small`, `SMALL_`, `SMALL` or `phone` in the drawing and the view
of `equilibrium/`, `particle-model/`, `molecular-shape/`, `galvanic-cell/`, `electrolytic-cell/`, `limiting/`,
`gas-laws/` and `energy-profile/`, with a rule for 600 pixels in the `.css` of all but the last; and besides:

- `seen` in `equilibrium/particles.ts`;
- in `particle-model/drawing.ts`, the parts that both layouts draw, moved into functions of their own: `stateContents`,
  `heatContents`, `thermometer`, `gasContents` and `inkContents`; and `smallHeatNames`;
- in `molecular-shape/drawing.ts`, the parts that both layouts draw, moved into functions of their own: `electrons`,
  `arcOf`, `drawDial` and `facts`; the place and scale that `project` takes; everything under *on a phone: the marks
  turn with the model*, which finds each symbol, charge, dipole and angle its place; and `drawFacts` and `inRow`;
- in `galvanic-cell/drawing.ts`, `solutes` in a `SideScene`, `ION_MARGIN`, and `sign` and `electronArrow`, which both
  layouts use;
- in `electrolytic-cell/drawing.ts`, `Layout`, which says where the beaker, the electrodes and the circuit are, with the
  laptop's places in `WIDE`; `inSmallBeaker`, which puts the ions in the narrower beaker; and `sign`;
- in `limiting/scene.ts`, `Stage`, which says where the reactants and the products are; in `limiting/drawing.ts`,
  `jiggled` and `drawContents`, which both layouts use, and `uncovered`, which leaves out a letter under another atom;
- in `energy-profile/`, everything under "on a phone" in `drawing.ts`, the `course` of `energyAt` and `curvePoints`, the
  size and width of `vArrow`, and the canvas of its own that a phone's Save uses;
- in `gas-laws/drawing.ts`, `Layout`, which says where the syringe, the thermometer and the bath are, with the laptop's
  places in `WIDE`; `drawNotes`, the sensor and the words beside the bath, moved into a function of its own; and `steep`
  and `zeroUnder` in the graph;
- `src/plugins/shared/labels.ts`, a file of this site's own: it writes each name in a crowded graph at the free place
  nearest to what it names, with a thin line back from further off. Its test is `labels.test.ts`.

Their tests are *on a phone* in their `drawing.test.ts`, and `e2e/lettering.e2e.ts`. If a sync touches those lines, keep
them, and run those tests.

Motion Sensor, Pitch Meter and Plot Data do the same. The lines that do it are this site's: everything with `small`,
`SMALL_` or `phone` in `src/plugins/shared/timeGraph.ts`, `MotionSensor.tsx`, `PitchMeter.tsx` and `PracticalGraph.tsx`;
`xNamesBelow` and `yNameUp` in `src/plugins/shared/graph.ts`; `fitParts` in `practical-graph/plot.ts`; and the file
`practical-graph/phonePlot.ts`. Their tests are `timeGraph.test.ts`, `phonePlot.test.ts` and `e2e/lettering.e2e.ts`. If
a sync touches those lines, keep them, and run those tests.

Fields does the same. The lines that do it are this site's: everything with `phone` or `PHONE_` in `fields/drawing.ts`
and `FieldsView.tsx`, where the labels on a phone's board go through `mapOf` in `shared/labels.ts`; `titleAt`, `nameUp`,
`under` and `vector` there; and the height of `.fi-tm-graphs` in `fields.css`. Their tests are `fields/phone.test.ts` and
`e2e/lettering.e2e.ts`. If a sync touches those lines, keep them, and run those tests.

On a laptop and in saved pictures too, some labels keep clear of lines and of each other. The lines that do it are this
site's:

- Plot Data: `words`, `wrap`, `numbered` and `fitText` in `practical-graph/plot.ts`, which put long names on more lines
  and give the numbers room, and `tickText` and `minus`, which write a true minus;
- Energy Profiles: `put`, `label` and `spread` in `energy-profile/drawing.ts`;
- Gas Laws: in `gas-laws/drawing.ts`, the places of *cm³*, *clamped*, *water bath* and the temperature at which the line
  meets the axis;
- Pitch Meter: in `shared/timeGraph.ts`, an empty graph that starts at 0 and the white patch under its words.

Their tests are *on a laptop* in `phonePlot.test.ts` and in the two `drawing.test.ts`, and *an empty graph of a pitch* in
`timeGraph.test.ts`. If a sync touches those lines, keep them, and run those tests.

A number box keeps the number typed, and one over its limit becomes the nearest number allowed when the box is left. The
lines that do it are this site's: `onBlur` in the `NumberField` of `src/plugins/shared/SimControls.tsx`; the
`DecimalInput` boxes for the temperature in `galvanic-cell/GalvanicCell.tsx`, the switch-off time in
`electrolytic-cell/ElectrolyticCell.tsx`, the two times in `test-timer/TestTimer.tsx` and the sheet's size in
`practical-graph/PracticalGraph.tsx`; and `empty` in `shared/DecimalInput.tsx`. Galvanic Cells shows a temperature's
decimals too, the timer shows its minutes with a decimal comma, and `typedAt` in `ElectrolyticCell.tsx` keeps a
half-typed switch-off time from stopping the cell. Inclined Plane, AC Generator and Circuits use these shared boxes
here, and Graph Paper, Kinematic Graphs, Free-body Diagrams and Energy Profiles use `shared/StepField.tsx`, where
ClassKernel has a `NumberField` in each tool: at a sync, leave its copies out. Their tests are *number boxes* and *a part's number over the limit*
in `e2e/tools.e2e.ts`. If a sync touches those lines, keep them, and run those tests.

What is typed into a tool stays until its tab is closed. `src/plugins/shared/useKept.ts` does it and is this site's own,
with `useKept.test.ts` and `e2e/kept.e2e.ts`; the lines that use it, in place of `useState`, are in
`question-variants/QuestionVariants.tsx` and `practical-graph/PracticalGraph.tsx`, which have a **Reset** button for it
here; `graph-paper/GraphPaper.tsx`, `motion-graph/MotionGraph.tsx`, `free-body/FreeBody.tsx` and
`energy-profile/EnergyProfile.tsx`; `galvanic-cell/GalvanicCell.tsx`, with `fitsCell` in `cell.ts`, and
`electrolytic-cell/ElectrolyticCell.tsx`; `tilt-meter/TiltMeter.tsx`, with **Clear the trials**, and
`motion-sensor/MotionSensor.tsx`, with its own `stop`. pH Curves has them in `titration/titrationStore.ts` (`START`,
`fitsTitration`, `readKept`) and one line in `Titration.tsx`; so do the Stopwatch, Refraction and TIR, Gas Laws and
Faraday's Law, in `stopwatchStore.ts`, `refractionStore.ts`, `gasStore.ts` and `inductionStore.ts` (`readKept`) and one
line (`keep`) in each one's view. The end of the Tilt Meter's description in `registry.ts` is this site's too. If a sync
touches those lines, keep them, and run those tests.

Five chemistry tools are corrected here where they contradicted the IEB data sheet or themselves. The lines that do it
are this site's: the *E*° of magnesium, nickel, bromine and gold in `galvanic-cell/cell.ts` and
`electrolytic-cell/electrolysis.ts`, zinc's molar mass in the second, and those of zinc and magnesium in
`limiting/limiting.ts`; `concentrationReason`, `emfChangers`, the net equation of a cell without a metal and the words
for swapped roles in `cell.ts` and `GalvanicCell.tsx`; `makesGas`, a positive *E*°cell and the total charge in
`electrolysis.ts` and `ElectrolyticCell.tsx`; everything with `settled` in `equilibrium/explain.ts`, and the line for no
*K*c in `ChemicalEquilibrium.tsx`; `figures` in `limiting.ts`, with the words for what is left over in
`LimitingReactants.tsx` and `limiting/drawing.ts`; and *R* in `gas-laws/`, which that sheet doesn't have. Their tests
are `view.test.ts` in each folder, and those in `cell.test.ts`, `electrolysis.test.ts`, `explain.test.ts` and
`limiting.test.ts`. The Periodic Table's data sheet (`chemistry/datasheet.ts`) has the IEB's *E*° as well, for every
couple on its sheet; `datasheet.test.ts` holds it and both cell tools to them. What that sheet doesn't give is marked:
`offSheet` in `datasheet.ts`, and `massOnSheet` and `enOnSheet` in `chemistry/elements.ts`. *R* in Chemical Equilibrium
is `R_GAS` in `equilibrium/equilibrium.ts`, 8,31 as everywhere else. If a sync touches those lines, keep them,
and run those tests.

On a phone, one finger scrolls the page from a picture and two zoom in on it, while a finger on something that can be
dragged moves that alone. `src/plugins/shared/useTouchDrag.ts` does it and is this site's own; the lines that use it,
one in each tool, are in `EnergyTrack.tsx`, `MolecularShape.tsx`, `GeneratorView.tsx`, `FieldsView.tsx`,
`ParticleModel.tsx`, `InductionView.tsx`, `CircuitBuilder.tsx` and `Refraction.tsx` (there with `aiming` and
`twoFingers`). In place of ClassKernel's `touch-action: none`, the pictures have no rule of their own, but for
`.ms-model`, `.cb-canvas` and `.tm-picture-box canvas` in `teacher-mode.css`; and `onRingClick` in `InductionView.tsx`
and `onLevelsClick` in `PhotoelectricView.tsx` answer a click, not the first touch. A new tool with something to drag
needs the hook as well. Their tests are *fingers on the pictures* in `e2e/phone.e2e.ts`. If a sync touches those lines,
keep them, and run those tests.

Nine physics tools are corrected here where they contradicted the IEB data sheet or themselves. The lines that do it are
this site's: `cellWorking` in `circuit-builder/solve.ts`; `motorNow` and `turnsClockwise` in `motor/motor.ts`;
`ringExplanation` and `dropGraphText` in `induction/induction.ts`, and *steady flux* in its `drawing.ts`; `frictionNow`
and the heading *The work done by friction* in `energy-track/trackModel.ts`; `restCaption` in `motion-sensor/motion.ts`;
`dopplerNumbers` and the name of the Doppler equation in `pitch-meter/`; `battery` in `photoelectric/drawing.ts`, and
`exact` and the threshold in `photons.ts`; the prism's true angles (`TRUE_PRISM`, `prismDrawnTir`), the words for 0°
and for two of the same medium, *Close to the critical angle* and the fibre's arc in `refraction/`; and the words for
pulses and reflections and the time axis after 10 s in `wave-machine/`. Their tests are in these folders' unit tests,
such as `Refraction.test.ts` and `WaveMachine.test.ts`, which read the page. The constants are the IEB's as well, such
as *G* = 6,7 × 10⁻¹¹, in `fields/fields.ts`, `fields/memo.ts`, `question-variants/expr.ts` (where `written` is how the
memo writes them) and `chemistry/datasheet.ts`; and on the Earth's surface Fields takes the sheet's *g* = 9,8 (`gFor`),
not GM/R². Their tests are in `fields.test.ts`, `memo.test.ts`, `expr.test.ts`, `variants.test.ts` and
`datasheet.test.ts`. So are the relative atomic masses in `chemistry/elements.ts` (Fe 56, S 32, a plain 99 for Tc), which
`elements.test.ts` holds to the sheet, one by one. The Earth's mass and radius and *R* aren't on it: `offSheet` in
`chemistry/datasheet.ts` and the notes in `fields/` say so. If a sync touches those lines, keep them, and run those tests.

In a box narrower than 560 pixels, seven graphs take the compact shape they have in teacher mode, with bigger lettering:
`isNarrow` in `src/plugins/shared/canvas.ts`, and `small` in the `draw` of `EnergyTrack.tsx`, `MotorView.tsx`,
`Refraction.tsx`, `WaveMachine.tsx`, `LimitingReactants.tsx`, `GasLaws.tsx` and `MolecularShape.tsx`. So that nothing
overlaps there, `motor/drawing.ts` and `limiting/drawing.ts` measure their numbers (`widest`), and the hint in
`gas-laws/drawing.ts` keeps clear of the axis. Their test is *the graphs take their compact shape* in
`e2e/phone.e2e.ts`. If a sync touches those lines, keep them, and run that test.

Everything else in ClassKernel (`src-tauri/`, the class pages in `src/components/` and `src/lib/`, `src/App.tsx`,
`src/hooks/`, the rest of the user guide) was deleted on purpose and should stay deleted.

## Step by step

```bash
git remote add upstream https://github.com/J4ckR4bbit/ClassKernel.git   # once
git fetch upstream
git checkout -b sync-classkernel
git merge upstream/main
```

Then sort out what the merge leaves:

1. **Files ClassKernel changed that were deleted here** (`deleted by us` in `git status`): keep them deleted.

   ```bash
   git status --porcelain | awk '$1=="DU"{print $2}' | xargs -r git rm -q
   ```

2. **Conflicts in the cut-down files listed above**: keep this version, then add only what a new tool needs from
   ClassKernel's version. For example, a new field in the store that the tool reads, or a new type it imports.

   ```bash
   git checkout --ours -- src/store/appStore.ts   # and likewise for each one
   ```

3. **`src/plugins/registry.ts`**: take ClassKernel's new tool entries and leave out the dashboards and parent reports.
   A tool marked `needsClassData: true` is kept off the site automatically. If it imports from the class pages, take
   its entry out.

4. **New files that belong to the desktop app**: the merge adds them without a conflict, so look for them:

   ```bash
   git diff --name-status HEAD...upstream/main | grep '^A' | grep -v 'src/plugins/'
   ```

   Delete any that are part of the desktop app (`src-tauri/`, class pages, the app's user guide). If you are not
   sure, delete it and see whether `npx tsc` still passes.

5. **A new tool**: add its id to `ALL_TOOLS` in `e2e/fixtures.ts`; the phone tests then check it fits a phone's screen.
   If it is a simulation like the others (two columns, a memo, **Show to class**), add its classes to the lists in
   `src/tools/simulations.css`, so its pictures fit the window and its memo goes after its settings, and to
   `SIMULATIONS` in `e2e/screens.e2e.ts`. If it has grey notes under its settings, add its id to `EXPLAINED_TOOLS` in
   `src/tools/explanations.tsx` (and its note class to `explanations.css`, if it has one of its own), and to the
   Explanations test in `e2e/tools-site.e2e.ts`.

6. **New browser tests in `e2e/tools.e2e.ts`**: ClassKernel's tests switch a tool on first with
   `await enableTools(page, […]);`. Delete those lines. `openTool` works as it is.

7. **The tools guide**: git usually follows the move to `docs/tools-guide.md`. If ClassKernel's changes land in a
   new `docs/user-guide/09-teaching-tools.md` instead, copy the new sections into `docs/tools-guide.md` and delete the
   old file. Pictures for a new tool: add its steps to `scripts/screenshots/tools.shots.ts` and run
   `npm run docs:screenshots`.

Check, then commit the merge:

```bash
npm install
npx tsc
npm test
npm run test:e2e
git commit
```

Open a pull request from `sync-classkernel` into `main`. Once it is merged, the site republishes itself.
