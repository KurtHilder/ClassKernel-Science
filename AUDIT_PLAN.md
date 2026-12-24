# Audit plan: ClassKernel Science

Audited on 21 and 22 December 2026 at commit `7de6fe3`, the version GitHub lists as live. This file is the only
change: nothing else in the repository has been touched, and nothing will be until you approve it.

- [Executive summary](#executive-summary)
- [What I checked, and what I couldn't](#what-i-checked-and-what-i-couldnt)
- [Simulation status table](#simulation-status-table)
- [Checked and fine](#checked-and-fine)
- Findings: [Critical](#critical-fix-immediately) · [High Impact](#high-impact-big-wins-for-speed-or-reliability) · [Polish](#polish-nice-to-have)
- [Roadmap](#roadmap)

## Executive summary

**The site is healthy.** All 36 tools open and run under `/ClassKernel-Science/` with no console errors. The physics
and chemistry I worked out by hand matches what the tools show. Pages load quickly, every tool works offline after one
visit, and all 843 unit tests and 180 browser tests pass. **Nothing relies on a server**: there is no server-side
routing, API route or run-time environment variable.

The trouble is at the edges: just after a deploy, when something unusual is typed, and on a phone. I found
**3 Critical, 11 High Impact and 30 Polish** items.

### Top risks

1. **A deploy can leave a visitor on a blank page that refreshing doesn't cure** (CRIT-01). The person most likely to
   be caught is you, checking the site around a merge.
2. **The microphone can stay on after someone leaves the Pitch Meter** (CRIT-02), with no button to stop it.
3. **Plot Data drops readings without saying so** (CRIT-03). It can't read "1 200" with our thousands space, so that
   point goes missing from the graph and the gradient.
4. **Number boxes can use a different number from the one typed** (HIGH-05): 310 K becomes 373 K, and 85° becomes 8°.
5. **A reload loses typed work and a running test timer** (HIGH-03, HIGH-04).
6. **On a phone, the labels inside 15 of the pictures are 4 to 5 pixels high**, and most pictures can't be zoomed
   (HIGH-09).

### Highest-impact wins

| Fix | Effort | What you gain |
| --- | --- | --- |
| CRIT-01 | Small | No more blank pages after a deploy, from one change in `src/tools/sw.js` |
| HIGH-11 | Small | A version that fails its browser tests can no longer go live. Today the site is live after about 1 minute, while those tests take about 6 |
| HIGH-05 | Small | Every number box uses the number typed. The better box is already in the code |
| HIGH-10 | Medium | Four simulations drop from 60–85 % to 20–24 % of a slow laptop's processor core while nothing is moving |
| POL-11 | Small | The main stylesheet halves (109 kB to 53 kB) and the offline download shrinks by 16 % |

I tried 13 of the 14 Critical and High Impact fixes in a scratch copy, a few of them in only one or two tools so far,
and most of the Polish fixes. With them all in together, the type-check is clean, and 843/843 unit tests and 180/180
browser tests pass under the live site's path. The one I couldn't try is HIGH-11, which only runs on GitHub itself.

## What I checked, and what I couldn't

I served the built site from a local stand-in for GitHub Pages, with the same `/ClassKernel-Science/` path, 10-minute
browser cache and 404 page. In Chromium I opened and ran every tool on laptop, tablet and phone screens and made
37 709 random taps, key presses and slider moves. I also measured memory, processor use and loading, and tried updates
and the offline copy. I read every tool's code as well.

**What I couldn't reach from here:**

- The live site itself: this machine's network blocks `kurthilder.github.io`.
- Safari, iPhone and iPad: only Chromium was available.
- Real phone sensors: I used simulated readings.
- The two visit counters, which run only at the live address.
- The outside links in the privacy notice.

**Please check these yourself, when you have a moment:**

1. On the live site, open DevTools → Network and reload. `index.html` should say `cache-control: max-age=600`; CRIT-01
   rests on that.
2. On a real phone, run the Tilt Meter, Motion Sensor, Magnetic Compass and Pitch Meter.
3. On an iPhone or iPad, listen for the Test Timer's chime and try the **Fullscreen** buttons (HIGH-03, POL-16).
4. Compare the constants and the *E*° values with the current IEB data sheet. The code uses *h* = 6,6 × 10⁻³⁴ J·s,
   *m*ₑ = 9,1 × 10⁻³¹ kg, *k* = 9,0 × 10⁹ N·m²·C⁻², *F* = 96 500 C·mol⁻¹ and *V*ₘ = 22,4 dm³·mol⁻¹. **Done for the
   simulations** on 23 December 2026, with the sheets of November 2025: these five agree, and four *E*° values and two
   relative atomic masses have been put right, with six *E*° in the Periodic Table's data sheet. The constants in
   Question Variants, Fields and the Periodic Table's data sheet are now the IEB's too, such as *G* = 6,7 × 10⁻¹¹
   N·m²·kg⁻², and so are all 68 relative atomic masses that the sheet gives, on the Periodic Table.
5. Check which ions are marked as in the syllabus: `src/plugins/chemistry/ions.ts:6` asks for this.
6. Decide how Question Variants' memo should round. It shows rounded values but calculates with the full ones, so a
   memo can read "2,67 × 5 = 13,33". That may be what you want.
7. Click each outside link in the privacy notice once: Cloudflare, GoatCounter, GitHub and the Information Regulator.

### How to read the findings

- **Effort:** *Small* is a few lines in one or two files. *Medium* is several files or a new shared piece. *Large* is
  tool by tool, over several pull requests.
- **Tried** means the fix ran in the scratch copy with all the tests passing. *Not tried* means exactly that.
- **Shared code** means the fix touches files that come from ClassKernel. `docs/syncing-from-classkernel.md` keeps
  those files unchanged so that updates merge cleanly. Offer these fixes to ClassKernel too, or list them on that
  page; otherwise a later sync could undo them.

## Simulation status table

**22 Pass, 11 Issue Found, 3 Needs Manual Check.** File paths are under `src/plugins/`. 🔒 marks a tool that needs the
access password.

- **Pass:** opens, runs and resets without errors, and gives the right numbers for the values it accepts.
- **Issue Found:** something in the tool's own working is wrong on the screen or in what it saves.
- **Needs Manual Check:** worked with simulated readings; needs a real phone.

The last column also lists problems that many tools share through common code (HIGH-04, HIGH-05, HIGH-09 and HIGH-10).
Those don't change a tool's status. POL-10, POL-12, POL-17 and POL-19 touch many tools too, and aren't repeated here.

| Tool | File | Status | What happens when it runs | Findings |
| --- | --- | --- | --- | --- |
| **Classroom** | | | | |
| Test Timer | `test-timer/TestTimer.tsx` | **Issue Found** | Counts reading time, then writing time, in all 3 displays. Ends late after the laptop has slept; a reload loses the countdown | HIGH-03, HIGH-05, POL-08, POL-16 |
| Clock | `clock/ClockView.tsx` | Pass | Every face shows the right time, in other time zones too | POL-13, POL-16 |
| Stopwatch | `stopwatch/StopwatchView.tsx` | Pass | Runs and records laps; keeps real time in a hidden tab | POL-16 |
| Noise Meter 🔒 | `noise-meter/NoiseMeter.tsx` | **Issue Found** | Shows 64 dB(A) and "Getting close…" for a test tone. The microphone stays on if the sound can't start | CRIT-02, POL-09 |
| **Assessment** | | | | |
| Graph Paper | `graph-paper/GraphPaper.tsx` | Pass | Redraws as settings change; saves a PNG at 300 dpi | HIGH-04, POL-05, POL-08 |
| Plot Data | `practical-graph/PracticalGraph.tsx` | **Issue Found** | Plots the example with a gradient of 4,99 V·A⁻¹ and saves it. Drops readings such as "1 200" without a word | CRIT-03, HIGH-04, HIGH-05, POL-08 |
| Kinematic Graphs | `motion-graph/MotionGraph.tsx` | Pass | The three graphs, displacement and distance follow the journey typed; saves | HIGH-04, HIGH-09, POL-08 |
| Free-Body Diagrams 🔒 | `free-body/FreeBody.tsx` | Pass | Arrows redraw to scale; the examples' net forces are right by hand; saves | HIGH-04, POL-05 |
| Energy Profiles 🔒 | `energy-profile/EnergyProfile.tsx` | Pass | Δ*H* and *E*ₐ match the energies typed; saves | HIGH-04, HIGH-09, POL-05 |
| Question Variants 🔒 | `question-variants/QuestionVariants.tsx` | **Issue Found** | Makes the versions and the memo. A soft return pasted from Word or PowerPoint makes a Word file that won't open | HIGH-04, HIGH-08, POL-08, POL-09 |
| **Physics** | | | | |
| Inclined Plane | `slope/SlopeSimulator.tsx` | Pass | The block reaches the bottom after 1,52 s at 2,30 m·s⁻¹, as worked out by hand | HIGH-05, HIGH-09 |
| Collisions | `collisions/CollisionsView.tsx` | Pass | Total momentum is the same before and after; elastic and stick-together both right | HIGH-05, HIGH-09, POL-01 |
| Trampoline 🔒 | `trampoline/TrampolineView.tsx` | Pass | The child bounces, lets the teddy go and it falls; stepping back and forward works | HIGH-05, HIGH-09, POL-01, POL-13 |
| Energy on a Track 🔒 | `energy-track/EnergyTrack.tsx` | Pass | Without friction, *E*ₚ + *E*ₖ stays constant to 0,1 % over 25 s | HIGH-05, HIGH-09, HIGH-10 |
| AC Generator | `generator/GeneratorView.tsx` | Pass | Turns 720°; the flux and emf graphs fill one sweep and stop | HIGH-05, HIGH-09, POL-13 |
| DC Motor 🔒 | `motor/MotorView.tsx` | **Issue Found** | Runs properly at first (3 A, 1,5 N on each side). At its strongest settings with back emf it shows −2 648 A | HIGH-05, HIGH-06, HIGH-09, HIGH-10, POL-01 |
| Faraday's Law 🔒 | `induction/InductionView.tsx` | Pass | Pushing the magnet in deflects the needle left, −38 mV; the drop and the ring are right too | HIGH-05, HIGH-09, HIGH-10, POL-01 |
| Circuits 🔒 | `circuit-builder/CircuitBuilder.tsx` | Pass | Lamps light at 100 %, 25 % and 25 %, and the meters agree | HIGH-05, HIGH-09, POL-18 |
| Photoelectric Effect 🔒 | `photoelectric/PhotoelectricView.tsx` | Pass | 990 nm gives 1,25 eV photons, no electrons and 0,0 µA | HIGH-05, HIGH-09, POL-13 |
| Fields 🔒 | `fields/FieldsView.tsx` | **Issue Found** | Forces and fields are right. A charge of 0 leaves "away from Q₁ ()" in the memo and a gap in the curve | HIGH-05, HIGH-09, POL-03 |
| Refraction and TIR 🔒 | `refraction/Refraction.tsx` | **Issue Found** | Snell's law and the critical angle are right. A reading taken at 0° puts "= NaN" in the memo | HIGH-05, HIGH-09, POL-04 |
| Wave Machine 🔒 | `wave-machine/WaveMachine.tsx` | Pass | Waves travel at *v* = *f*λ; pulses, pausing and stepping work | HIGH-05, HIGH-09, HIGH-10, POL-01, POL-18 |
| **Chemistry** | | | | |
| Periodic Table | `chemistry/ChemistryReference.tsx` | Pass | Sodium shows atomic number 11, relative atomic mass 23, electronegativity 0,9 and its electron shells | POL-08, POL-28 |
| Collision Theory | `reaction-rates/ReactionRates.tsx` | Pass | 116 collisions, 6 of them effective (5,2 %) | HIGH-05, HIGH-09, POL-13, POL-14 |
| Chemical Equilibrium 🔒 | `equilibrium/ChemicalEquilibrium.tsx` | Pass | All 4 reactions settle where *Q*c = *K*c | HIGH-05, HIGH-09, POL-13 |
| pH Curves | `titration/Titration.tsx` | Pass | The tap runs and the curve follows; 7 points are right by hand | HIGH-04, POL-08, POL-20 |
| Galvanic Cells 🔒 | `galvanic-cell/GalvanicCell.tsx` | **Issue Found** | Runs, and shows +1,099 V at 1,03 and 0,97 mol·dm⁻³. Typing 310 K gives 373 K | HIGH-04, HIGH-05, HIGH-09, POL-05 |
| Electrolytic Cells 🔒 | `electrolytic-cell/ElectrolyticCell.tsx` | **Issue Found** | *Q* = *It* = 2,00 A × 132 s = 264 C. Typing 2,5 minutes gives 25 | HIGH-04, HIGH-05, HIGH-09, POL-05, POL-18 |
| Particle Model 🔒 | `particle-model/ParticleModel.tsx` | **Issue Found** | Melting, boiling, diffusion and pressure work. The heating curve's clock runs on after the end | HIGH-05, HIGH-07, HIGH-09, POL-08, POL-14 |
| Limiting Reactants 🔒 | `limiting/LimitingReactants.tsx` | Pass | Particles react 2 H₂ : 1 O₂ and the bars agree | HIGH-05, HIGH-09 |
| Gas Laws 🔒 | `gas-laws/GasLaws.tsx` | Pass | At 5 °C: 92,4 kPa, and *pV* = 3 696 kPa·cm³ | HIGH-05, HIGH-09, HIGH-10 |
| Molecular Shape 🔒 | `molecular-shape/MolecularShape.tsx` | Pass | Shows 120° for a trigonal planar molecule, with the dipoles cancelling | HIGH-05, HIGH-09, HIGH-10 |
| **Phone sensors** | | | On a laptop these show a QR code to open them on a phone | |
| Tilt Meter 🔒 | `tilt-meter/TiltMeter.tsx` | **Needs Manual Check** | A simulated 7,0° tilt gives tan θ = 0,12 | HIGH-04, POL-15 |
| Motion Sensor 🔒 | `motion-sensor/MotionSensor.tsx` | **Needs Manual Check** | A simulated phone at rest gives 0,00 m·s⁻² | HIGH-04, HIGH-09, POL-15 |
| Magnetic Compass 🔒 | `magnetic-compass/MagneticCompass.tsx` | **Needs Manual Check** | A simulated heading of 320° reads 320° | POL-15 |
| Pitch Meter 🔒 | `pitch-meter/PitchMeter.tsx` | **Issue Found** | Shows 398 Hz for the test tone. The microphone stays on if you leave during the permission question | CRIT-02, HIGH-09, POL-05 |

## Checked and fine

These need no work. They're listed so that nobody has to check them again.

| Area | Result |
| --- | --- |
| Loops and timers | Every loop and interval stops when you leave a tool, apart from CRIT-02 (the Noise Meter keeps listening on purpose). Every simulation limits its time step to 0,05 s or 0,1 s, and after 4 s in a hidden tab each one carries on without a jump |
| Memory | Opening each tool 6 to 12 times leaves the same number of page elements and listeners as before |
| Reset | Every simulation with a **Reset** returns to its first screen. Ten quick run-and-resets leave exactly one loop running |
| Extreme values | 37 709 random actions caused no crash. What they did turn up is in POL-03, POL-04 and POL-18 |
| Sharpness | Simulations are sharp on high-density screens, apart from the details in POL-05 |
| Phone layout | No tool scrolls sideways at 390 pixels wide, and turning the phone round works |
| Loading | On a slow phone connection (1,6 Mbit/s) the front page shows its main content (LCP) in 1,2 s, with a layout shift (CLS) of 0,02 |
| Response | With the processor slowed 4 times, the slowest answer to a tap, key or slider was 160 ms or less on 10 of the 12 screens measured. Faraday's Law (216 ms) and the DC Motor (208 ms) are just over the 200 ms that counts as good |
| Script sizes | The front page needs 218 kB in 10 requests. The main script is 100 kB as sent. Each tool's code loads only when it's opened, and the largest is 30 kB. There are no heavy chart, maths or highlighting libraries, and no unused packages |
| Images and fonts | Pictures are drawn on the spot, so the only image files are two tiny SVGs and the app icons (57 kB in all). The fonts come from the site itself, and text shows before they arrive |
| Links | All 36 links on the front page open their tool, and all 134 links between the repository's documents work |
| Offline | All 36 tools open with the network off after one visit |
| Subpath | Every file path is relative, and every `#/…` address works under `/ClassKernel-Science/`. Addresses without the `#` are POL-07 |
| Security | No secrets in the code, no unsafe HTML, no `eval`. The access password is described in the docs as a courtesy, not security, and only its hash is in the code |
| Science | Checked separately by hand or by calculation: inclined planes, collisions, energy, gas laws, the photoelectric effect, hydrogen's 655 nm line, Snell's law, the Doppler effect, pH, heating time and equilibrium |

## Critical (fix immediately)

- [x] **CRIT-01: A deploy can leave a visitor on a blank page that stays blank** (Small, tried)
  - **Where:** `src/tools/sw.js:19-21`
  - **Problem:** When a new version goes live, the service worker saves all 121 files for offline use. It takes them
    through the browser's ordinary cache, and GitHub Pages lets browsers keep files for 10 minutes. If you opened the
    site less than 10 minutes before a deploy, the new offline copy can get the *old* `index.html`, which asks for
    files that no longer exist. In my test the page went blank and stayed blank after refreshing, and after closing
    and opening it. Only the next deploy cured it. This can really happen: on 18 December two merges came 6 minutes
    apart.
  - **Best fix:** Fetch everything fresh, except the files in `assets/`, whose names change with their contents. Then
    check that the page belongs to this build before using the new copy.

    ```js
    const fresh = (file) => new Request(inScope(file), { cache: file.startsWith("assets/") ? "default" : "reload" });

    self.addEventListener("install", (event) => {
      event.waitUntil(
        (async () => {
          const cache = await caches.open(CACHE);
          await cache.addAll(FILES.map(fresh));
          // The page must be this build's own. If not, keep the version already here and try again next visit.
          const page = await (await cache.match(inScope("index.html"))).text();
          const named = Array.from(page.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g), (m) => m[1]);
          if (named.length === 0 || !named.every((file) => FILES.includes(file))) {
            await caches.delete(CACHE);
            throw new Error("The page downloaded is not this version's");
          }
        })(),
      );
    });
    ```

  - **Watch out for:** The deploy that carries this fix is already protected by it. Someone who is stuck now is freed
    by the next deploy, but only after closing every tab and window of the site; refreshing isn't enough. Clearing the
    site's data also frees them, but loses their saved settings. Until this is live, leave 10 minutes between looking
    at the live site and merging.
  - **Check it:** Serve two builds one after the other with `Cache-Control: max-age=600`. Open the first, switch to
    the second within 10 minutes and press **Reload**. Wait until the 10 minutes are over, then refresh: the second
    version should appear. The pull request should include this as a browser test. On the live site, DevTools →
    Application → Cache storage should show an `index.html` that names an `assets/index-….js` in the same cache.
  - **Done:** in a safer form than the one above. The page is checked *before* anything else is downloaded, so a wrong
    page costs almost nothing and no offline copy ever has to be deleted. The browser test is `e2e/deploy.e2e.ts`.

- [x] **CRIT-02: The microphone can stay on after you leave the tool** (Small, tried, shared code)
  - **Where:** `src/plugins/pitch-meter/PitchMeter.tsx:69-80` and `:82-129`;
    `src/plugins/noise-meter/noiseStore.ts:119-128` and `:170-171`
  - **Problem:** Tap **Start** in the Pitch Meter, open another tool while the browser is still asking for permission,
    then allow it. The microphone turns on and stays on, on a screen with no Stop button, until the tab is closed. In
    both meters it also stays on, next to an error message, if the sound can't start after permission is given.
    Nothing is recorded or sent, but the browser's recording light stays on, and a learner or parent would rightly ask
    why.
  - **Best fix:** In the Pitch Meter, count the starts and stops, so that a late answer knows it's too late:

    ```tsx
    const turn = useRef(0);                                  // goes up with every stop
    const stop = () => { turn.current++; /* …the rest as now… */ };

    // in start(), after stop():
    const mine = turn.current;
    let stream: MediaStream | null = null;
    const ctx = new AudioContext();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ /* …as now… */ });
      await ctx.resume().catch(() => undefined);
      if (mine !== turn.current) throw new Error("stopped"); // left the tool while the browser was asking
      // …the rest as now…
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
      if (mine !== turn.current) return;                     // nobody is there to read a message
      setError(micError(e));
      setState("idle");
    }
    ```

    In `noiseStore.ts`, declare `let stream: MediaStream | null = null;` before the `try`, and add
    `stream?.getTracks().forEach((t) => t.stop());` as the first line of the `catch`.
  - **Watch out for:** The Noise Meter keeps listening on other screens on purpose, and shows a small meter there.
    That stays as it is.
  - **Check it:** With the permission question open, go to the Clock and then allow the microphone. The browser's
    recording light should go out at once.
  - **Done:** as above. The browser tests are *nothing stays on* in `e2e/sensors.e2e.ts`; they cover POL-15 too.

- [x] **CRIT-03: Plot Data drops readings without saying so** (Small, tried, shared code)
  - **Where:** `src/plugins/practical-graph/PracticalGraph.tsx:42-44`, `:46-55`, `:134-142`, `:219` and `:222`;
    `src/plugins/practical-graph/plot.ts:474-477` and `:484-501`
  - **Problem:** A reading written "1 200", with our thousands space, isn't read as a number, so its point silently
    disappears. I typed (0,5; 1 200), (1,0; 2 400), (1,5; 850) and (2,0; 1 150), and only one point was plotted, with
    no message. Pasting the same readings replaces the table with just (1,5; 850), unless the spreadsheet uses
    non-breaking spaces. A true minus sign (−) isn't read either. Worst of all, a pasted line "1 200 5" with only
    spaces between the columns is plotted as (1; 200). A learner can end up with a wrong gradient and no clue why.
  - **Best fix:** Use one careful reader for typing and pasting, in place of both `toNumber` functions:

    ```ts
    /** One reading as typed or pasted: "0,55", "0.55", "1 200" (any kind of space), "−5", "1,2E-3". Null if it isn't a number. */
    export function parseReading(text: string): number | null {
      const s = text
        .trim()
        .replace(/^[−–]\s?/, "-")
        .replace(/(e)[−–]/i, "$1-")
        // A space only where it sets off thousands: "1 200", but not "1 200 5" or "0,5 200".
        .replace(/^[+-]?\d{1,3}(\s\d{3})+(?!\d)/, (thousands) => thousands.replace(/\s/g, ""))
        .replace(",", ".");
      if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }

    // in parseReadings, after `if (fields.length < 2) continue;`
    // Split on spaces, "1 200 5" could be (1; 200) or (1 200; 5): leave it out rather than guess.
    if (fields.length > 2 && !/[\t;]/.test(line) && /\s/.test(line.trim())) continue;
    ```

    Then tell the user what happened:
    - Outline a box that can't be read (`aria-invalid`) and add a line with `role="alert"`: "A reading outlined in red
      isn't a number, so it isn't plotted."
    - After a paste, say "Read 3 pairs from the clipboard; left out 1 line that isn't two numbers".
    - Write pasted values back with a decimal comma. Line 140 uses `String(p.x)`, which gives a decimal point.
  - **Watch out for:** Three columns separated only by spaces are now left out, with a message. Columns copied from
    Excel or Google Sheets are separated by tabs, so they aren't affected. A line with only "1 200" on it is read as
    (1; 200) only when another line shows that these are pairs.
  - **Check it:** Type and paste the four readings above: all four are plotted. Type `850x` and `1 200 5`: both boxes
    are outlined. Add unit tests for `parseReading` with "1 200" (ordinary, non-breaking and narrow spaces), "−1 150",
    "12 34" and "1 200 5", and for `parseReadings` with "0,5 1 200".
  - **Done:** as above, with a worse fault found on the way. One cell copied from Excel, such as "0,55", was read as the
    pair (0; 55), and that pair replaced the whole table; it now goes into its own box. A single column was read as
    pairs too, and now nothing is pasted, with a message that says why. `hasPairs` in `plot.ts` tells them apart.

## High Impact (big wins for speed or reliability)

- [x] **HIGH-01: A damaged address gives a blank page** (Small, tried)
  - **Where:** `src/tools/routing.ts:33`, called from `src/tools/ToolsApp.tsx:81` and `:115`; `src/main.tsx:29-33`
  - **Problem:** A stray `%` in the address, such as `#/100%` or a link cut short by an app, makes
    `decodeURIComponent` fail. Nothing at the top of the site catches errors, so the visitor sees a blank page. Also,
    `#/circuits/`, `#/CIRCUITS` and `#/circuits?x=1` open the front page instead of Circuits, without saying why.
  - **Best fix:** Read the address more forgivingly:

    ```ts
    let named = hash.replace(/^#\/?/, "").replace(/[/?].*$/, "");
    try {
      named = decodeURIComponent(named);
    } catch {
      return null; // a damaged address: the list of tools
    }
    named = named.trim().toLowerCase();
    ```

    Then add a last-resort error boundary, `src/components/RootBoundary.tsx`, around `<ToolsApp />` in `main.tsx`. It
    shows "Something went wrong" and a button back to all the tools
    (`onClick={() => location.assign(location.pathname)}`).
  - **Watch out for:** Anything after a `?` in the address is ignored. If you ever put settings there, read them
    first.
  - **Check it:** Add these addresses to `src/tools/routing.test.ts`. Then open `#/100%` (front page) and
    `#/CIRCUITS/` (Circuits).
  - **Done:** as above, with browser tests for the addresses and for the last-resort screen in
    `e2e/tools-site.e2e.ts`.

- [x] **HIGH-02: Tools won't open in a page left open across an update** (Small, tried; do HIGH-03 and HIGH-04 first)
  - **Where:** `src/tools/pwa.ts:108-120`; the message comes from `src/components/PluginView.tsx:20-30`
  - **Problem:** With the site open in two tabs, pressing **Reload** in one replaces the files the other still needs.
    Opening a tool there gives "Circuits stopped working: Failed to fetch dynamically imported module", and its own
    **Reload** button does nothing. The same happens after a deploy in any browser without an offline copy, such as a
    private window.
  - **Best fix:** Load the new version when a tool's code is missing, at most once a minute:

    ```ts
    const RELOADED_KEY = "classkernel.site.reloadedForUpdate";

    function reloadForNewVersion(): void {
      try {
        const last = Number(sessionStorage.getItem(RELOADED_KEY)) || 0;
        if (!navigator.onLine || Date.now() - last < 60_000) return;
        sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
      } catch {
        return; // can't rule out a loop: show the tool's own message instead
      }
      location.reload();
    }

    // first line of startPwa(), before the check for a service worker
    window.addEventListener("vite:preloadError", reloadForNewVersion);

    // in the Reload button's run(), before postMessage: another tab has already switched
    if (worker.state !== "installed") return location.reload();
    ```

  - **Watch out for:** Don't call `event.preventDefault()` in that listener: the tool then shows a different error for
    a moment. This fix reloads the page by itself, so typed work and a running timer must survive a reload first.
  - **Check it:** Open the site in two tabs, publish a new version, press **Reload** in one, then open a tool in the
    other. It should reload and open the tool.
  - **Done:** as above. The screen says that the tool is loading until the new version opens it, so the error doesn't
    show for a moment first.

- [x] **HIGH-03: The Test Timer can end late, and a reload loses it** (Medium, tried except the chime, shared code)
  - **Where:** `src/plugins/test-timer/timer.ts:29-38` (line 35), `src/plugins/test-timer/timerStore.ts:36-84`,
    `src/lib/chime.ts:5-9`
  - **Problem:** Writing time starts when the timer *notices* that reading time is over, not when it was over. In a
    hidden tab the browser may let it look only once a minute, so the test can end up to a minute late. A sleeping
    laptop is worse: asleep from minute 5 to minute 60 of a 10 + 180 minute test, it shows 180 minutes left instead of 130.
    A reload, including the one in the update notice, loses the countdown without warning.
  - **Best fix:** Count each phase from the end of the one before:

    ```ts
    let { phase, deadline } = s;
    while (now >= deadline && phase < s.phases.length - 1) deadline += s.phases[++phase].seconds * 1000;
    if (now >= deadline) return { state: { ...s, phase, deadline, remaining: 0, running: false, finished: true }, event: "finish" };
    return { state: { ...s, phase, deadline, remaining: (deadline - now) / 1000 }, event: phase === s.phase ? "none" : "phase" };
    ```

    Then keep the running timer in `sessionStorage` (`classkernel.test-timer.running`). Save it on start, pause,
    resume, +1 min, skip, stop, dismiss and each change of phase. On loading, read it back, bring it up to date with
    the new `tick` without a chime, and carry on counting.
  - **Watch out for:** `sessionStorage` belongs to one tab, so closing the tab still ends the timer. The chime is a
    separate risk: its sound is first set up when it has to play, and Safari may keep such a sound silent. Set it up
    in the **Start** tap instead (`audioCtx ??= new AudioContext(); void audioCtx.resume();`). I couldn't try that
    without Safari.
  - **Check it:** Add a unit test: 60 minutes into 10 + 180 minutes, one `tick` gives 130 minutes left. In the
    browser, start a timer and reload: it's still counting. On an iPhone or iPad, listen for the chime.
  - **Done:** as above, and measured in Chrome with the tab hidden for 7 minutes: the chime came 15, 35 and 55 s late
    before, and less than 1 s late now. Chrome lets a repeating clock in a hidden tab run only once a minute, but a
    single timer set by a tap still runs on time, so the end of each phase now has one of its own. The chime on an
    iPhone or iPad still needs a listen.

- [x] **HIGH-04: Typed work is lost on Back or reload, without warning** (Medium, tried in Question Variants and Plot
  Data, shared code)
  - **Where:** The state that isn't kept:
    - `src/plugins/question-variants/QuestionVariants.tsx:116-117`
    - `src/plugins/practical-graph/PracticalGraph.tsx:99-100`
    - `src/plugins/free-body/FreeBody.tsx:136-137`
    - `src/plugins/motion-graph/MotionGraph.tsx:84-85`
    - `src/plugins/energy-profile/EnergyProfile.tsx:59`
    - `src/plugins/graph-paper/GraphPaper.tsx:103`
    - `src/plugins/galvanic-cell/GalvanicCell.tsx:144` and
      `src/plugins/electrolytic-cell/ElectrolyticCell.tsx:149-158`
    - `src/plugins/tilt-meter/TiltMeter.tsx:36-39` and `src/plugins/motion-sensor/MotionSensor.tsx:58-62`
    - `src/plugins/titration/titrationStore.ts:62` (survives Back, but not a reload)
  - **Problem:** Type a question, a table of readings or a set of forces, press Back or reload, and it's gone.
    Pressing **Reload** in the update notice does the same. `README.md:86` tells users that "set-ups are remembered by
    your browser", which isn't true of these tools.
  - **Best fix:** A small shared hook, `src/plugins/shared/useKept.ts`, used in place of `useState`:

    ```ts
    /** useState that is kept in this tab: a reload, Back or a look at another tool finds the work as it was left. */
    export function useKept<T>(key: string, start: T, valid: (v: unknown) => v is T): [T, Dispatch<SetStateAction<T>>] {
      const [value, setValue] = useState<T>(() => {
        try {
          const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
          return valid(saved) ? saved : start; // `valid` turns away what an older version saved in another shape
        } catch {
          return start;
        }
      });
      useEffect(() => {
        try {
          sessionStorage.setItem(key, JSON.stringify(value));
        } catch {
          // Not kept; it still works until the page closes.
        }
      }, [key, value]);
      return [value, setValue];
    }
    ```

    Give each of these tools a **Start again** button that puts the example back. Add a sentence to the privacy notice
    in both places, `PRIVACY.md:14-17` and `src/tools/PrivacyNotice.tsx:26-30`, and change `PRIVACY_UPDATED` in
    `src/tools/contact.ts:17`.
  - **Watch out for:** I chose `sessionStorage` so that nothing, such as a draft test question, stays behind on a
    shared computer: it lasts until the tab is closed. `localStorage` would keep the work for days. That choice is
    yours.
  - **Check it:** In each tool: type something, press Back and then Forward, and reload. The work is still there. A
    new tab starts empty.
  - **Done:** as above, in all of them, with `sessionStorage`. The button is called **Reset**, as it was already in six
    of these tools; the Tilt Meter got **Clear the trials**. A cell that was running comes back paused, as far as it had
    run, and the Motion Sensor keeps its last run too. If a tool can't show what was kept for it, it breaks once and
    lets that go, so a reload starts it afresh. A browser can reopen a closed tab with the work in it, so the guide says
    to press **Reset** first on a shared computer. Not listed above, but kept as well, because HIGH-02 will reload the
    page by itself: the Stopwatch, and the readings recorded in Refraction, Gas Laws and Faraday's Law.

- [x] **HIGH-05: Number boxes can use a different number from the one typed** (Small, tried, shared code)
  - **Where:**
    - Boxes that correct every keystroke: `src/plugins/galvanic-cell/GalvanicCell.tsx:482-494`,
      `src/plugins/electrolytic-cell/ElectrolyticCell.tsx:554-567`, `src/plugins/test-timer/TestTimer.tsx:200-205` and
      `:209-214`, `src/plugins/practical-graph/PracticalGraph.tsx:293-300` and `:304-311`
    - Boxes that forget a value over the limit: `src/plugins/shared/SimControls.tsx:63` and its copies in
      `src/plugins/slope/SlopeSimulator.tsx:110`, `src/plugins/generator/GeneratorView.tsx:89` and
      `src/plugins/circuit-builder/CircuitBuilder.tsx:152`
  - **Problem:** In the first group, typing 310 K gives 373 K, 2,5 minutes gives 25, and a width of 120 mm gives 250.
    In the second, a value over the limit leaves the last digits that fitted: 85° gives 8°, 1 200 nm gives 120 nm,
    30 V gives 3 V. All 13 such boxes that I took over their limit did this, and 18 tools use them. The box is
    outlined only while you type, so it's easy to carry on with the wrong value.
  - **Best fix:** For the first group, use the site's own `DecimalInput` (`src/plugins/shared/DecimalInput.tsx`),
    which already does this properly:

    ```tsx
    <DecimalInput label="Temperature in kelvin" min={273} max={373} decimals={1}
      value={state.temperature} onChange={(temperature) => patch({ temperature })} />
    ```

    Use limits of 0 to 600 for the timer's minutes, 1 to 600 for the electrolytic cell, 60 to 250 for the graph's
    width and 50 to 250 for its height. For the second group, go to the nearest value allowed when the box is left:

    ```tsx
    onBlur={() => {
      if (n !== null && (n < min || n > max)) onChange(Math.min(max, Math.max(min, n)));
      setDraft(null);
    }}
    ```

  - **Watch out for:** A number over the limit becomes the limit, without a message: 120° on the Inclined Plane becomes
    the steepest angle it allows. That is now 90°, not 80°, in a pull request of its own.
  - **Check it:** In Galvanic Cells, type 310, 298,5 and 500: the box keeps 310 and 298,5, and turns 500 into 373.
    Type 2,5 in the Test Timer and 95 on the Inclined Plane: the timer keeps 2,5 and the angle goes to its limit.
  - **Done:** as above, with four additions. The temperature takes two decimals, so that 298,15 K can be typed, and the
    picture, the readouts and the memo show the same number as the box. Clearing a time in the Test Timer still leaves
    that phase out (`empty` in `DecimalInput.tsx`). The timer shows 2,5 minutes as `2,5m`, not `3m`. And typing a new
    switch-off time while an electrolytic cell runs doesn't switch it off half-way, at the 4 of 45.

- [x] **HIGH-06: The DC Motor breaks down at its strongest settings** (Small, tried)
  - **Where:** `src/plugins/motor/motor.ts:155-171` (lines 165-166)
  - **Problem:** With back emf on, 6 V, 0,5 Ω, 0,5 T, 100 turns and 10 cm sides, the current should never pass *V*/*R*
    = 12 A. The tool shows −2 648 A and a back emf of 1 330 V, while the speed jumps between 125, 6 919 and 225 rpm.
    The time step is too long for so strong a motor, so each step overshoots by more than the last.
  - **Best fix:** Work out the back emf and the drag at the *end* of each step (a semi-implicit step), which can't
    overshoot:

    ```ts
    const k = p.backEmf && on && p.resistance > 0 ? torquePerAmp(p, s.theta) : 0;
    const push = motorTorque(p, s.theta, current(p, s.theta, 0, on)) - dir * hold;
    const h = dt / INERTIA;
    omega = (s.omega + h * push) / (1 + h * ((k * k) / (p.resistance || 1) + DRAG));
    ```

  - **Watch out for:** Ordinary settings hardly change: the default motor turns at 1 597,16 rpm instead of
    1 597,65 rpm. A shorter time step would also work, but it costs far more processing.
  - **Check it:** The 12 motor tests still pass. Add one: at the settings above, the current never passes 12 A and the
    speed settles.
  - **Done:** as above. From the usual settings to the strongest (12 V with the biggest load), the speed over ten turns
    is within 0,01 % of the same motor worked out in steps ten times as fine. At the settings above, the current stays
    under 12 A and the coil averages 179 rpm. I had marked this as shared code, but the DC Motor was built for this
    site, so the page about ClassKernel needs no new line.

- [x] **HIGH-07: The heating curve runs on after the experiment is over** (Small, tried)
  - **Where:** `src/plugins/particle-model/matter.ts:183` (the run ends at `:198-209`); the loop is
    `src/plugins/particle-model/ParticleModel.tsx:212-227`
  - **Problem:** At the top temperature the heater switches itself off, but the clock keeps going. The time axis keeps
    stretching and squeezes the curve into the left of the graph, just when a class is reading it. Heating water ends
    after 10,3 minutes; the graph had run on to 42,2 minutes before I stopped it.
  - **Best fix:** `if (dt <= 0 || run.stopped) return;`
  - **Watch out for:** `setHeater` clears `run.stopped`, so choosing **Heat** or **Cool** carries on as before. It
    would be neater to hide **Pause** once the run is over.
  - **Check it:** Heat water at ×60 until it stops, then wait 30 seconds. The clock should stay at 10,3 minutes, and
    the curve should keep its shape.
  - **Done:** as above. **Pause** stays, because the particles in the picture keep moving after the end. The Particle
    Model was built for this site too, so there is nothing to list for ClassKernel.

- [x] **HIGH-08: Question Variants can save a Word file that won't open** (Small, tried)
  - **Where:** `src/plugins/question-variants/docx.ts:89`; `src/plugins/question-variants/variants.ts:279`
  - **Problem:** A soft return (Shift+Enter) copied from Word or PowerPoint contains a hidden character that a Word
    file may not hold. It goes into the saved file, which is then invalid. The teacher finds out only when opening it.
  - **Best fix:** Treat the soft return as a new line, and remove the other characters that aren't allowed:

    ```ts
    // docx.ts, at the start of xmlText
    s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    // variants.ts, in textToBlocks
    .split(/\r?\n|[\u000B\u2028\u2029]/)
    ```

  - **Watch out for:** I checked the file with an XML reader, because there is no Word here.
  - **Check it:** Paste a PowerPoint line with a soft return, save, and open the file in Word. Add a unit test that
    `xmlText("a\u000Bb")` gives `"ab"`.
  - **Done:** as above, and a page break copied from Word starts a new paragraph too. LibreOffice opens the new file and
    refuses the old one; the check in Word itself is still to do. I had marked this as shared code, but Question
    Variants was built for this site, so the page about ClassKernel needs no new line.

- [x] **HIGH-09: On a phone, picture labels are too small to read and can't be zoomed** (Medium, then Large; tried in
  part; shared code)
  - **Where:**
    - Touch: `src/plugins/shared/sim-controls.css:34`, `src/plugins/shared/teacher-mode.css:22`,
      `src/plugins/generator/generator.css:25`, `src/plugins/circuit-builder/circuit-builder.css:49`,
      `src/plugins/energy-track/energy-track.css:5`, `src/plugins/molecular-shape/molecular-shape.css:4`,
      `src/plugins/refraction/refraction.css:5`, `src/plugins/fields/fields.css:27`
    - Graph size: `src/plugins/energy-track/EnergyTrack.tsx:103`, `src/plugins/molecular-shape/MolecularShape.tsx:79`,
      `src/plugins/wave-machine/WaveMachine.tsx:123`, `src/plugins/motor/MotorView.tsx:210`,
      `src/plugins/refraction/Refraction.tsx:93`, `src/plugins/limiting/LimitingReactants.tsx:171`,
      `src/plugins/gas-laws/GasLaws.tsx:95`
    - Label size: `src/plugins/shared/canvas.ts:78-103`
  - **Problem:** Each picture is drawn for a laptop and shrunk to fit. On a phone 390 pixels wide, the typical label
    is 4,2 to 5,0 pixels high in 15 tools: Collisions, Energy on a Track, AC Generator, DC Motor, Faraday's Law,
    Photoelectric Effect, Refraction, Wave Machine, Collision Theory, both cells, Limiting Reactants, Gas Laws,
    Molecular Shape and Pitch Meter. It is 5,4 to 6,4 pixels in Inclined Plane, Circuits, Motion Sensor and Kinematic
    Graphs, and 7,8 in Energy Profiles. About 9 is the least that's comfortable. In 17 simulations a finger on the
    picture doesn't scroll the page either, and two fingers don't zoom it. `README.md:15` says every tool works on a
    phone, and a phone is what many learners have.
  - **Best fix, in three steps:**
    1. **Let fingers scroll and zoom** (Small; tried in Photoelectric Effect, Energy on a Track and Fields). Take
       `touch-action: none` out of the first two rules above. Give the pictures that are dragged
       `touch-action: pinch-zoom` instead: `.et-scene`, `.gen-app`, `.ms-model`, `.rf-aim`, `.cb-canvas`,
       `.fi-tm-box > canvas`, and a new class for the pictures at `src/plugins/induction/InductionView.tsx:1028`,
       `src/plugins/fields/FieldsView.tsx:527` and `src/plugins/particle-model/ParticleModel.tsx:691`.
    2. **Use the small graphs on narrow screens** (Small; tried in Energy on a Track). Seven tools already have a
       graph with bigger lettering for teacher mode. Use it whenever the box is narrow:

       ```ts
       const small = fit || (graphRef.current?.parentElement?.clientWidth ?? 999) < 560;
       const graph = graphRef.current && (small ? sizeCanvas(graphRef.current, SMALL_W, SMALL_H, fit) : sizeCanvas(graphRef.current, GRAPH_W, GRAPH_H, false));
       // …and pass `small` instead of `fit` to drawGraph
       ```

    3. **Set a smallest label size, tool by tool** (Large; tried as an experiment). In `src/plugins/shared/canvas.ts`,
       `text()` and `richText()` would use:

       ```ts
       const SMALLEST = 9; // CSS pixels on the screen
       function readable(ctx: CanvasRenderingContext2D, size: number): number {
         const c = ctx.canvas;
         if (!c.isConnected || !c.width) return size; // a picture being saved stays as it is
         const t = ctx.getTransform();
         const shown = Math.hypot(t.a, t.b) * (parseFloat(c.style.width) / c.width); // t.a alone is 0 for a turned axis label
         return shown > 0 ? Math.max(size, SMALLEST / shown) : size;
       }
       ```

       **Done for the six tools open to every visitor:** Inclined Plane, Collisions, AC Generator, Collision Theory,
       Kinematic Graphs and pH Curves. Not with the code above: letters that only grow run into each other, so each of
       these has a narrower picture on a phone, laid out for it. The typical label is now 9,8 to 12,5 pixels high there,
       in place of 4,4 to 6,8, and the browser test is `e2e/lettering.e2e.ts`. The locked tools and Plot Data
       followed in the same way, as told below.

  - **Also repaired, on every screen:** four small drawing faults that step 3 turned up, in the saved files too: a label
    on an arc (AC Generator), arrows cut off (Inclined Plane, Collisions) and an axis's name on its numbers (Kinematic
    Graphs). And a mistake that came with step 3: a small or zoomed window on a laptop got the phone's pictures, which
    came out too small in teacher mode, and too big for their box on the AC Generator's page.
  - **Watch out for:** Step 3 makes labels collide in the busiest pictures: DC Motor, Gas Laws, Collision Theory,
    Molecular Shape, Photoelectric Effect, Energy on a Track and Wave Machine. There, move the side notes out of the
    picture and into the page on narrow screens. AC Generator, both cells and parts of Inclined Plane set their own
    lettering, so each needs its own change.
  - **Done, step 3 for the locked chemistry tools:** Chemical Equilibrium (typical label 10,5 pixels high in
    place of 9,1, and the smallest 9,1 in place of 3,7), Particle Model (10,5 to 11,2 in place of 8,1, and the smallest
    9,9 in place of 7), Molecular Shape (11,2 in place of 7,1, and the smallest 10,3 in place of 4,4), Galvanic Cells
    and Electrolytic Cells (both 11,2 in place of 4,7, and the smallest 10,5 in place of 3,4), Limiting Reactants
    (9,8 in place of 5,7, and the smallest, a subscript, 8,4 in place of 3,7), Gas Laws (11,2 in place of 5,4, and
    the smallest 10,4 in place of 4,0) and Energy Profiles (11,1 in place of 7,7, and the smallest, a subscript, 8,1 in
    place of 5,5). They have their own pictures for a phone, as the six open tools do.
  - **Done, step 3 for the last three:** Motion Sensor (typical label 12,1 pixels high in place of 5,4, and the smallest
    10,5 in place of 4,7), Pitch Meter (10,5 in place of 4,7) and Plot Data (10,3 in place of 7,0). The files they save
    are the same as from a laptop.
  - **Check it:** On a real phone, two fingers zoom every picture and dragging still works. In a browser test at
    390 × 844, the typical label is at least 9 pixels high.
  - **Done, step 3 for the locked physics tools:** Circuits (typical label 11,1 pixels high in place of 6,2),
    Energy on a Track (10,7 in place of 4,4), DC Motor (11,2 in place of 5,0), Faraday's Law (10,4 to 11,7 in place of
    4,7), Photoelectric Effect (11,7 in place of 5,0), Refraction and TIR (11,2 in place of 5,7) and Wave Machine (10,5
    to 12 in place of 4,7). In Circuits the boy's own layout stays as he built it: each piece of writing takes the clear
    place nearest its own part. In Refraction and TIR the angles' values stand still and only their names move with the
    ray. In Wave Machine the names ride along with the wave and the values stand still.
  - **Done, steps 1 and 2:** One finger scrolls the page from all 17 pictures, and two zoom in, in teacher mode on a
    phone too. `pinch-zoom` alone would still have kept one finger from scrolling, so a small shared hook
    (`src/plugins/shared/useTouchDrag.ts`) keeps the page still only while something is being dragged; Molecular Shape's
    model still turns under a finger anywhere on it. The seven graphs take their compact shape in a box narrower than
    560 pixels, and their axis titles and words now keep clear of the numbers and bars. Tried with touches in
    Chromium's phone screen, not yet on a real phone.

- [x] **HIGH-10: Six simulations keep redrawing when nothing moves** (Medium, tried in five, shared code)
  - **Where:** The `draw()` in each loop: `src/plugins/energy-track/EnergyTrack.tsx:128`,
    `src/plugins/motor/MotorView.tsx:144`, `src/plugins/wave-machine/WaveMachine.tsx:197`,
    `src/plugins/molecular-shape/MolecularShape.tsx:92`, `src/plugins/gas-laws/GasLaws.tsx:110` and
    `src/plugins/induction/InductionView.tsx:294`
  - **Problem:** These draw the picture and the graph 60 times a second even when paused or not yet started. On a slow
    laptop (processor slowed 4 times), four of them use 60 to 85 % of a processor core while nothing moves.
    Simulations that check first use 13 to 22 %. That drains batteries and warms phones, and leaves less for other
    programs.
  - **Best fix:** Ten tools already draw only when something has changed (for example
    `src/plugins/slope/SlopeSimulator.tsx:177-183` and `:227-228`). Put that in a shared hook,
    `src/plugins/shared/useRedraw.ts`:

    ```ts
    /** Whether the picture needs drawing again. Every render marks it, and so does the window changing size. */
    export function useRedraw(): MutableRefObject<boolean> {
      const dirty = useRef(true);
      dirty.current = true;
      useEffect(() => {
        const again = () => {
          dirty.current = true;
        };
        window.addEventListener("resize", again);
        return () => window.removeEventListener("resize", again);
      }, []);
      return dirty;
    }

    // in the loop
    if (runningRef.current) {
      /* …move things on, as now… */
      dirty.current = true;
    }
    if (!dirty.current) return;
    dirty.current = false;
    draw();
    ```

    The same four tools then use 20 to 24 %.
  - **Watch out for:** In Molecular Shape, also draw while the model is being dragged. In DC Motor, keep the code
    after `draw()` running. Gas Laws can rest only while its particles are hidden. Faraday's Law can rest only on the
    **Drop** tab; it already has a `dirty` flag (`src/plugins/induction/InductionView.tsx:114-115` and `:141`) that
    nothing reads. I haven't tried that one.
  - **Check it:** Open each tool and leave it. In DevTools → Performance, a recording shows no drawing. Then run it,
    drag things, narrow the window and open teacher mode: the picture must follow every time.
  - **Done:** in all six, with a hook that looks at the size of each picture's box itself. The one above listens for the
    window changing size, so it would miss a scrollbar appearing, the explanations being switched off, or the window
    moving to a projector. Gas Laws' and Molecular Shape's graphs also rest while the particles move or the model turns.
    At rest none of the six draws anything, and they use 18 to 23 % of a core, measured as above, in place of 60 to
    98 %. To look for pictures left behind, I used each tool at random, some 2 000 times in all, and compared every
    line of what was on the screen with a fresh drawing: they never differed. The browser tests are in
    `e2e/redraw.e2e.ts`.

- [ ] **HIGH-11: The site goes live before its browser tests finish** (Small, not tried)
  - **Where:** `.github/workflows/tools-site.yml:10-13`, `:20-22` and `:24-45`; `.github/workflows/test.yml:3-6`
  - **Problem:** A merge to `main` publishes after about 1 minute, with only the unit tests run. The browser tests,
    which open and use every tool, take about 6 minutes in a separate workflow that nothing waits for. If they fail,
    the broken version is already live. `main` isn't protected either, and every commit on a pull request is tested
    twice.
  - **Best fix:** Make publishing wait for the tests:

    ```yaml
    # .github/workflows/test.yml
    on:
      pull_request:
      workflow_call: # lets the publishing workflow run these tests first
      workflow_dispatch:
    permissions:
      contents: read
    ```

    ```yaml
    # .github/workflows/tools-site.yml
    concurrency:
      group: pages
      cancel-in-progress: false # a deploy that has started is allowed to finish
    jobs:
      test:
        uses: ./.github/workflows/test.yml
        permissions:
          contents: read
      deploy:
        needs: test
        # …the rest as now, without its own `npm test`
    ```

    Then, in Settings → Branches, protect `main`: require a pull request, and require **Unit tests and build** and
    **Browser tests** to pass. Update `docs/development.md:87` and `:111` to match.
  - **Watch out for:** Two tests fail now and then for reasons of their own. Fix POL-25's time limit and POL-30 in the
    same pull request, so that they don't hold up a deploy. A merge will take about 7 minutes to go live instead of 1.
    Branches without a pull request aren't tested unless you start the workflow yourself.
  - **Check it:** Merge a small change. In the Actions tab, **Build and publish** should start only after both test
    jobs are green, and a pull request should show each test once.
  - **Done so far:** the two workflows and the documents. I also corrected four more tests that didn't wait for what they
    check: Wave Machine's **Back to the start** in `e2e/tools.e2e.ts`, and three of the front page in
    `e2e/tools-site.e2e.ts`. **Still to do in GitHub's settings:** protect `main`, as described above.

## Polish (nice to have)

- [x] **POL-01: The arrow keys stop working in teacher mode after a tap** (Small, tried)
  - **Where:** `src/plugins/shared/TimeControls.tsx:135`
  - **Problem:** In Collisions, DC Motor, Wave Machine, Trampoline and Faraday's Law (**Drop** tab), ← and → step
    through time. In teacher mode they stop as soon as you tap any button, because teacher mode counts as a dialog and
    the keys are ignored inside dialogs. `docs/tools-guide.md` promises them at `:438`, `:489`, `:625` and `:953`.
  - **Best fix:** In that line, change `[role='dialog']` to `[role='dialog']:not(.teacher-mode)`.
  - **Check it:** Open teacher mode in Collisions, tap **Pause**, press →. The time moves on by one step.

- [x] **POL-02: Keyboard users can wander out of teacher mode** (Small, tried, shared code)
  - **Where:** `src/plugins/shared/TeacherMode.tsx:292-298` and `:347`
  - **Problem:** Opening teacher mode leaves the focus behind it, Tab goes on into the page underneath, and closing it
    doesn't go back to **Show to class**.
  - **Best fix:** Add `ref={box} tabIndex={-1}` to the dialog, and this beside the Escape handler:

    ```tsx
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
      box.current?.focus({ preventScroll: true });
      const onTab = (e: KeyboardEvent) => {
        if (e.key !== "Tab" || !box.current) return;
        const stops = Array.from(
          box.current.querySelectorAll<HTMLElement>("button, input, select, textarea, summary, a[href], [tabindex='0']"),
        ).filter((el) => !el.matches(":disabled, [tabindex='-1']") && el.getClientRects().length > 0);
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const leaving = e.shiftKey ? at <= 0 : at === stops.length - 1;
        if (!stops.length || !leaving) return;
        e.preventDefault();
        stops[e.shiftKey ? stops.length - 1 : 0].focus();
      };
      window.addEventListener("keydown", onTab);
      return () => {
        window.removeEventListener("keydown", onTab);
        // The tool's page is drawn again after this, with a new button.
        requestAnimationFrame(() => document.querySelector<HTMLElement>("button[title^='Teacher mode']")?.focus({ preventScroll: true }));
      };
    }, []);
    ```

  - **Check it:** Open teacher mode in Circuits and press Tab 70 times: the focus never leaves it. Press Escape: the
    focus is on **Show to class**.

- [x] **POL-03: A charge of 0 in Fields leaves a gap and an empty bracket** (Small, tried)
  - **Where:** `src/plugins/fields/drawing.ts:684`; `src/plugins/fields/memo.ts:81`
  - **Problem:** With a charge of 0, the curve starts with 0 ÷ 0, and the memo says "= 0 N, repulsion: away from Q₁
    ()".
  - **Best fix:** `pts.push([r, r > 0 ? C / (r * r) : 0]);` in the drawing. In the memo, when `c.magnitude` is 0,
    write only `= 0 ${unit}`, with no direction.
  - **Check it:** Set Q₁ to 0: the curve lies along the axis, and the memo says "= 0 N" and no direction.
  - **Done:** as above, and in the two other places where the memo gave a 0 a direction: the net force when it is the
    only one, and the components when it acts at an angle. On the board, a force or field of 0 no longer has a label,
    which used to land on another charge and cover its + or −. Fields was built for this site, not for ClassKernel, so I
    had wrongly marked this as shared code.

- [x] **POL-04: A reading at 0° in Refraction puts "= NaN" in the memo** (Small, tried)
  - **Where:** `src/plugins/refraction/optics.ts:244-250`; wording at `:234` and `:268`
  - **Problem:** At 0° both sines are 0, so the memo divides 0 by 0. Also, when both media have the same refractive
    index, the memo calls the second one "optically denser".
  - **Best fix:** Use the last reading that was taken at an angle:

    ```ts
    const r = readings.filter((x) => x.glass > 0).pop();
    if (r) {
      // …as now
    }
    ```

    For the wording: "The second medium isn't optically less dense (n₂ ≥ n₁), so there is no critical angle."
  - **Check it:** Take one reading at 0°, then one at 40°. The memo works out *n* from the second.
  - **Done:** as above. The optical fibre's note and picture made the same claim about a cladding with the core's
    refractive index, so I reworded those too. Refraction was also built for this site, so it isn't shared code.

- [x] **POL-05: Some pictures are slightly squeezed or soft** (Small, tried for the cells, shared code)
  - **Where:** `src/plugins/galvanic-cell/GalvanicCell.tsx:183-184`,
    `src/plugins/electrolytic-cell/ElectrolyticCell.tsx:223-224`, `src/plugins/pitch-meter/PitchMeter.tsx:169-174`,
    `src/plugins/free-body/drawing.ts:233-234`, `src/plugins/graph-paper/drawing.ts:413-414`,
    `src/plugins/energy-profile/drawing.ts:246-247`
  - **Problem:** On a phone, Electrolytic Cells is stretched 12,6 % and Galvanic Cells 5,8 %, because the box's
    padding isn't taken off. The Pitch Meter's graph keeps its old width when the phone is turned while it's stopped.
    On high-density screens, the previews in Free-Body Diagrams, Graph Paper and Energy Profiles are a little soft.
    The saved pictures are fine.
  - **Best fix:** For the cells, measure the inside of the box, as Circuits does:

    ```ts
    const pad = getComputedStyle(stage);
    const boxW = stage.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
    const boxH = stage.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
    const width = Math.max(200, Math.min(boxW, (boxH * SCENE_W) / SCENE_H || Infinity));
    ```

    For the Pitch Meter, redraw when the window changes size. For the previews, make the canvas larger by the screen's
    `devicePixelRatio` and draw at that scale, as `sizeCanvas` in `src/plugins/shared/canvas.ts:15` does.
  - **Check it:** Half-cell beakers and circles keep their shape on a phone.

- [x] **POL-06: The update notice is easy to miss** (Small, tried)
  - **Where:** `src/store/appStore.ts:92-93`, `src/components/Overlays.tsx:16-26`, `src/tools/pwa.ts:122-137`
  - **Problem:** "A new version of ClassKernel Science is ready" shows for 6 seconds and is gone. A page left open all
    week, such as the installed app or a classroom computer, doesn't look for a new version until someone reloads it.
  - **Best fix:** Let a notice with a button stay (`toastTimer = action ? undefined : setTimeout(…, 2500)`) and give
    it a "Not now" button that closes it. Then look for a new version when the page is looked at again:

    ```ts
    let asked = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden || Date.now() - asked < 3_600_000) return; // at most once an hour
      asked = Date.now();
      registration.update().catch(() => undefined);
    });
    ```

  - **Watch out for:** Do HIGH-03 and HIGH-04 first, so that **Reload** doesn't cost anyone their work.
  - **Check it:** Publish a new version with the site open, and come back to it after an hour: the notice appears and
    stays.
  - **Done:** as above. Because it stays, another message only covers it for a moment, it sits above a running timer on
    a small screen instead of over it, and it isn't shown over something that is being shown to the class.

- [x] **POL-07: Addresses without the `#` don't open the tool** (Small, tried)
  - **Where:** no `public/404.html` yet; `src/tools/sw.js:39-40`
  - **Problem:** `…/ClassKernel-Science/circuits` shows GitHub's own 404 page. For someone who has the offline copy,
    `…/circuits/` gives a blank page, because the page then looks for its files in the wrong folder.
  - **Best fix:** Add `public/404.html`, which GitHub Pages shows for any address that isn't a file:

    ```html
    <!doctype html>
    <html lang="en-ZA">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="robots" content="noindex" />
        <title>Page not found · ClassKernel Science</title>
        <script>
          // "/ClassKernel-Science/circuits" → "/ClassKernel-Science/#/circuits"
          var parts = location.pathname.split("/").filter(Boolean);
          var last = parts[parts.length - 1];
          if (parts.length > 1 && !/\./.test(last)) location.replace("/" + parts[0] + "/#/" + last);
        </script>
      </head>
      <body style="font-family: sans-serif; max-width: 30rem; margin: 15vh auto; padding: 0 1rem">
        <h1>Page not found</h1>
        <p><a href="/ClassKernel-Science/">Open ClassKernel Science</a></p>
      </body>
    </html>
    ```

    In `sw.js`, answer only the real front page with `index.html`, and any other page address with `404.html`:

    ```js
    const { pathname } = new URL(request.url);
    const root = new URL(self.registration.scope).pathname;
    const home = pathname === root || pathname === `${root}index.html`;
    const lookup = request.mode === "navigate" ? inScope(home ? "index.html" : "404.html") : request;
    ```

  - **Check it:** `/circuits`, `/circuits/` and `/tools/circuits` all open Circuits: in a private window, in a browser
    with the offline copy, and with the network off.

- [x] **POL-08: Some boxes, tables and pictures have no name for screen readers** (Small, tried in part, shared code)
  - **Where:** `src/plugins/practical-graph/PracticalGraph.tsx:212`, `:219` and `:222`;
    `src/plugins/test-timer/TestTimer.tsx:255`; `src/plugins/chemistry/PeriodicTable.tsx:119`;
    `src/plugins/chemistry/DataSheetView.tsx:69`; empty headings at `src/plugins/titration/Titration.tsx:562`,
    `src/plugins/question-variants/QuestionVariants.tsx:225`, `src/plugins/motion-graph/MotionGraph.tsx:187`,
    `src/plugins/particle-model/ParticleModel.tsx:918` and `src/plugins/equilibrium/ChemicalEquilibrium.tsx:92`;
    pictures at `src/plugins/graph-paper/GraphPaper.tsx:252`, `src/plugins/motion-graph/MotionGraph.tsx:284` and
    `src/plugins/practical-graph/PracticalGraph.tsx:334`
  - **Problem:** Plot Data's 12 reading boxes and the Test Timer's list of saved timers have no names. The periodic
    table says it's a grid but has no rows. The pictures in Graph Paper, Kinematic Graphs and Plot Data have no
    description; all the others do.
  - **Best fix:** Name each reading box (``aria-label={`Reading ${i + 1}, x`}``) and the list
    (`aria-label="Load a preset"`). Give the periodic table `role="group"`, and change each empty `<th>` to `<td />`.
    In the data sheet, put a real button in the first cell instead of `role="button"` on the row. Give the three
    pictures `role="img"` and an `aria-label`, as Energy Profiles does. (I haven't tried these last two.)
  - **Check it:** Run the axe extension in the browser on these tools: no missing names and no empty headings.

- [x] **POL-09: Two pieces of text are too pale** (Small, tried, shared code)
  - **Where:** `src/plugins/noise-meter/noise-meter.css:28`; `src/plugins/question-variants/question-variants.css:46`
  - **Problem:** The units beside the Noise Meter's reading, and the small page-break label in Question Variants, have
    a contrast of 3,0 : 1. The guideline (WCAG AA) is 4,5 : 1 for text of this size.
  - **Best fix:** `color: var(--text)` for `.nm-unit` (15 : 1), and `color: #5f6b78` for `.qv-break` (5,4 : 1).
  - **Check it:** axe reports no contrast problems on either tool.

- [x] **POL-10: Headings skip a level, and some rows are hard to tap** (Small, tried except the scrolling boxes)
  - **Where:** `src/tools/ToolsApp.tsx:172`; `src/tools/tools-site.css:40`. The scrolling boxes are at
    `src/plugins/shared/sim-controls.css:29`, `src/plugins/slope/slope.css:23`,
    `src/plugins/galvanic-cell/galvanic-cell.css:28` and `src/plugins/generator/generator.css:20`
  - **Problem:** In 33 tools the headings go from level 1 to level 3, which confuses people who move by heading. The
    rows that open and close are only 18 to 20 pixels high. In 9 tools, Safari users can't scroll the settings with
    the keyboard.
  - **Best fix:** Two changes in this site's own files clear the first two everywhere:

    ```tsx
    // ToolsApp.tsx, just before <PluginPane … />
    <h2 className="sr-only">Settings and results</h2>
    ```

    ```css
    /* tools-site.css, after .sr-only */
    .tools-site main summary { padding-block: 5px; }
    ```

    Add `tabIndex={0}` to the scrolling boxes when you next change those tools.
  - **Check it:** axe reports no skipped headings, and the pages look the same.

- [x] **POL-11: Most of the main stylesheet is never used, and fonts are saved twice** (Small, tried)
  - **Where:** `src/styles.css` (all of it), `vite.config.ts:48`, `src/tools/precache.ts:15`
  - **Problem:** `src/styles.css` still holds the styles of ClassKernel's desktop screens. `docs/development.md:48`
    says they were left because they're slow to check by eye. Only 28 % of the main stylesheet is used on the front
    page, and every visitor waits for all of it. The offline copy also saves each font twice: as `.woff2`, and as the
    older `.woff`, which none of the browsers this site runs in needs.
  - **Best fix:** Let the build leave out the unused styles, so the shared file itself stays as it is. Run
    `npm install --save-dev --save-exact @fullhuman/postcss-purgecss@9.1.0`, then:

    ```ts
    // vite.config.ts
    import purgecss from "@fullhuman/postcss-purgecss";

    css: {
      postcss: {
        plugins: [
          purgecss({
            content: ["index.html", "src/**/*.{ts,tsx}"],
            defaultExtractor: (code: string) => code.match(/[\w-]+/g) ?? [],
            safelist: {
              standard: [/^(tm|zone|mark|em-tm|em-board|gc-tm|pe-board|site-group)-/], // class names the code puts together
              greedy: [/data-/], // the theme and the colour scheme
            },
          }),
        ],
      },
    },
    ```

    ```ts
    // precache.ts
    const SKIP = /(^|\/)sw\.js$|\.(map|woff)$|(^|\/)\.[^/]+$/;
    ```

    The main stylesheet goes from 109 kB to 53 kB (21,4 kB to 11,2 kB as sent), and the offline copy from 899 kB to
    758 kB.
  - **Watch out for:** A class name that the code builds from parts, such as `` `tm-${layout}` ``, must be in the
    safelist, or its style disappears. Without `/data-/`, the navy colours go. With the list above I compared 21 910
    elements on 37 screens, each in three views, and none changed.
  - **Check it:** The browser tests pass, and the site looks the same in the light and dark themes and in teacher
    mode.

- [x] **POL-12: Dragging a slider saves the settings about 60 times a second** (Medium, tried in Trampoline, shared
  code)
  - **Where:** for example `src/plugins/slope/slopeStore.ts:116-119`; 10 simulations have their own copy of `remember`
  - **Problem:** Each movement writes to the browser's storage, which makes the page wait. A one-second drag wrote 57
    times.
  - **Best fix:** One shared helper, `src/lib/saved.ts`, that saves 0,3 s after the last change:

    ```ts
    const waiting = new Map<string, object>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function write() {
      for (const [key, value] of waiting) {
        try {
          localStorage.setItem(key, JSON.stringify(value));
        } catch {
          // Not remembered on this computer.
        }
      }
      waiting.clear();
    }
    export function remember(key: string, value: object) {
      waiting.set(key, value);
      clearTimeout(timer);
      timer = setTimeout(write, 300);
    }
    if (typeof window !== "undefined") window.addEventListener("pagehide", write); // the unit tests have no window
    ```

  - **Check it:** Drag a slider for a second: the settings are written once, and a reload keeps the last value.

- [x] **POL-13: Damaged saved settings can freeze a tool** (Medium, tried in Trampoline, shared code)
  - **Where:** `src/plugins/trampoline/trampolineStore.ts:38-53`, `src/plugins/generator/generatorStore.ts:35-48`,
    `src/plugins/photoelectric/photonStore.ts:69-83`, `src/plugins/reaction-rates/rateStore.ts:24-35`,
    `src/plugins/equilibrium/equilibriumStore.ts:36-47` and `:114`, `src/plugins/clock/ClockView.tsx:26-32`
  - **Problem:** Saved settings are checked for their type, but not for sensible values. A bounce height of −5 freezes
    Trampoline every time it opens, and AC Generator shows "NaN°". The boxes don't allow such values, so this needs
    damaged storage or a later version with other limits. But the visitor can't get out of it without clearing the
    site's data.
  - **Best fix:** Check each value against the box's own limits, in the same shared file:

    ```ts
    type Checks<T> = { [K in keyof T]?: (v: T[K]) => boolean };

    export function loadSaved<T extends object>(key: string, start: T, ok: Checks<T> = {}): T {
      let saved: Partial<T> = {};
      try {
        saved = (JSON.parse(localStorage.getItem(key) ?? "{}") ?? {}) as Partial<T>;
      } catch {
        // Damaged: the defaults.
      }
      const out = { ...start };
      for (const k of Object.keys(start) as Array<keyof T>) {
        const v = saved[k] as T[typeof k];
        if (v !== null && typeof v === typeof start[k] && (typeof v !== "number" || Number.isFinite(v)) && (ok[k]?.(v) ?? true)) out[k] = v;
      }
      return out;
    }

    // for example, in trampolineStore.ts
    params: loadSaved(PARAMS_KEY, DEFAULT_PARAMS, { bounceHeight: (h) => h >= 0.2 && h <= 3 /* … */ }),
    ```

  - **Check it:** In DevTools, set `classkernel.trampoline.params` to `{"bounceHeight":-5}` and reload: the tool opens
    at 1,2 m.

- [x] **POL-14: Two graphs keep every reading for ever** (Small, tried, shared code)
  - **Where:** `src/plugins/particle-model/diffusion.ts:249`; `src/plugins/reaction-rates/rates.ts:438`
  - **Problem:** Left running for a whole lesson, the list of points keeps growing, and all of it is drawn on every
    frame.
  - **Best fix:** Drop every second point once there are more than 2 000, with a small `src/lib/thin.ts`:

    ```ts
    export function thin<T>(points: T[], most = 2000): T[] {
      return points.length <= most ? points : points.filter((_, i) => i % 2 === 0 || i === points.length - 1);
    }
    // after each push
    sim.history = thin(sim.history);
    ```

  - **Check it:** A unit test: 2 001 points become 1 001, with the first and last kept.

- [x] **POL-15: Phone sensors can stay on after you leave the tool** (Small, tried with simulated sensors, shared
  code)
  - **Where:** `src/plugins/shared/SensorKit.tsx:45-76`; `src/plugins/shared/sensors.ts:132`
  - **Problem:** As with the microphone in CRIT-02: press **Start**, leave while the phone is asking, then allow it.
    The sensor keeps running and the screen is kept awake, which drains the battery.
  - **Best fix:** Remember that the user has left:

    ```tsx
    // SensorKit.tsx, in start(), after halt()
    let left = false;
    stopRef.current = () => {
      left = true;
    };
    setState("asking");
    const answer = await askForSensors(kind);
    if (left) return;
    ```

    ```ts
    // sensors.ts, in ask()
    const got = await navigator.wakeLock.request("screen");
    if (wanted) lock = got;
    else await got.release();
    ```

  - **Check it:** On an iPhone, start the Tilt Meter, go back while it asks, then allow. The screen still goes dark as
    usual.

- [x] **POL-16: The Fullscreen buttons do nothing on an iPhone** (Small, tried without an iPhone, shared code)
  - **Where:** `src/plugins/clock/ClockView.tsx:138-143`, `src/plugins/stopwatch/StopwatchView.tsx:193-198`,
    `src/plugins/test-timer/TestTimer.tsx:156-161`
  - **Problem:** An iPhone's browser doesn't let a page fill the screen, so the button does nothing. When a browser
    refuses, the error isn't caught either.
  - **Best fix:** One shared helper, `src/lib/fullscreen.ts`, in place of the three copies. Show the button only when
    `canFullscreen()` is true:

    ```ts
    export const canFullscreen = (): boolean => typeof document.documentElement.requestFullscreen === "function";

    export async function toggleFullscreen(el: HTMLElement | null): Promise<void> {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await el?.requestFullscreen();
      } catch {
        // The browser said no: the screen stays as it is.
      }
    }
    ```

  - **Check it:** On an iPhone the button is gone. On a laptop it still fills the screen.
  - **Done:** as above, except that the button goes by `document.fullscreenEnabled`, so it's also left out where another
    site shows this one in a frame that may not fill the screen. An iPad older than iPadOS 16.4 doesn't know the command
    by this name either, so the button is gone there too. The browser tests are in `e2e/older-browsers.e2e.ts`. Not yet
    tried on an iPhone.

- [x] **POL-17: On older iPads, eight pictures don't finish drawing** (Small, tried without an iPad)
  - **Where:** the `drawing.ts` files of 13 simulations, which call `ctx.roundRect` 26 times; the fix is imported at
    `src/main.tsx:19`
  - **Problem:** Safari before version 16 (iOS 15) has no `roundRect`. With that command taken away in Chromium,
    Trampoline, Chemical Equilibrium, Gas Laws, Energy on a Track, Circuits, Wave Machine, Electrolytic Cells and
    Limiting Reactants failed on every frame and left the picture unfinished.
  - **Best fix:** Add the command where it's missing, in a new `src/lib/roundRect.ts`, imported in `main.tsx`:

    ```ts
    if (!CanvasRenderingContext2D.prototype.roundRect) {
      CanvasRenderingContext2D.prototype.roundRect = function (x: number, y: number, w: number, h: number, radii: number | DOMPointInit | Iterable<number | DOMPointInit> = 0) {
        const r = Math.min(typeof radii === "number" ? radii : 0, w / 2, h / 2);
        this.moveTo(x + r, y);
        this.arcTo(x + w, y, x + w, y + h, r);
        this.arcTo(x + w, y + h, x, y + h, r);
        this.arcTo(x, y + h, x, y, r);
        this.arcTo(x, y, x + w, y, r);
        this.closePath();
      };
    }
    ```

  - **Watch out for:** Those iPads can't read `color-mix()` either, which the styles use for some colours (Safari 16.2
    and later), so parts of the site will look plainer. I haven't seen it on a real one.
  - **Check it:** With `roundRect` deleted before the page loads, all 36 tools draw without errors.
  - **Done:** as above; a browser test in `e2e/older-browsers.e2e.ts` does what "Check it" says. The 200 rounded boxes
    that I found the tools drawing come out the same as with the browser's own command, dot for dot. Not tried on an
    older iPad.

- [x] **POL-18: Resizing the window fills the error log in three simulations** (Small, tried, shared code)
  - **Where:** `src/plugins/circuit-builder/CircuitBuilder.tsx:354`,
    `src/plugins/electrolytic-cell/ElectrolyticCell.tsx:237`, `src/plugins/wave-machine/WaveMachine.tsx:228`
  - **Problem:** Each change of size gives "ResizeObserver loop completed with undelivered notifications". It's
    harmless, but it hides real errors. I counted 24 in one test.
  - **Best fix:** Do the work on the next frame, and cancel that frame when the tool closes:

    ```ts
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    // …and in the clean-up, when the tool closes
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
    ```

  - **Check it:** Drag the window's edge for a few seconds: no errors, and the picture still follows.

- [x] **POL-19: A tiny negative number shows as "-0,00"** (Small, tried, shared code)
  - **Where:** `src/plugins/numbers.ts:34`
  - **Problem:** `formatFixed(-0.001, 2)` gives "-0,00", which looks like a mistake to a learner.
  - **Best fix:** Drop the sign when the rounded number is 0:

    ```ts
    const fixed = n.toFixed(decimals);
    const [whole, fraction] = (Number(fixed) === 0 ? fixed.replace("-", "") : fixed).split(".");
    ```

  - **Check it:** Add a unit test: −0,001 to 2 decimals gives "0,00", and −1 234,5 still keeps its sign.

- [x] **POL-20: The tap in pH Curves runs slow on a busy computer** (Small, tried, shared code)
  - **Where:** `src/plugins/titration/Titration.tsx:98`
  - **Problem:** The tap adds a fixed volume at each tick, however late the tick comes. With the processor slowed 12
    times it ran 8 % too slowly, and in a hidden tab it almost stops.
  - **Best fix:** Use the time that has really passed:

    ```ts
    let last = performance.now();
    const interval = setInterval(() => {
      const now = performance.now();
      const { add, tapRate } = useTitration.getState();
      add(tapRate * Math.min(0.25, (now - last) / 1000)); // a hidden tab doesn't empty the burette behind your back
      last = now;
    }, 50);
    ```

  - **Check it:** With the tap open for 10 s, the volume added is 10 times the rate shown.

- [x] **POL-21: Shared links have no title or picture** (Small, tried)
  - **Where:** `index.html:2` and `:18`
  - **Problem:** The page has no Open Graph tags, so a link shared on WhatsApp or Teams may show only the address. The
    page also says its language is `en`, while the manifest says `en-ZA`.
  - **Best fix:** Change to `<html lang="en-ZA">`, and add above the title:

    ```html
    <link rel="canonical" href="https://kurthilder.github.io/ClassKernel-Science/" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="https://kurthilder.github.io/ClassKernel-Science/" />
    <meta property="og:title" content="ClassKernel Science" />
    <meta property="og:description" content="Physical Sciences simulations, graph makers and timers that open in any browser." />
    <meta property="og:image" content="https://kurthilder.github.io/ClassKernel-Science/icons/icon-512.png" />
    <meta name="twitter:card" content="summary" />
    ```

  - **Watch out for:** Every tool shares this one title and picture, because the part after `#` never reaches the
    server. For the same reason search engines see one page, so a sitemap would list one address. `robots.txt` works
    only at the top of `kurthilder.github.io`, which this repository can't change. I'd add neither.
  - **Check it:** Send yourself the link on WhatsApp after the deploy.

- [x] **POL-22: Nothing shows while the site loads, or without JavaScript** (Small, tried)
  - **Where:** `index.html:21`
  - **Problem:** On a slow connection the page is blank for about a second. With JavaScript off it stays blank.
  - **Best fix:** Put a line of text on the page for each case:

    ```html
    <div id="root"><p style="font: 16px sans-serif; padding: 24px">Opening ClassKernel Science…</p></div>
    <noscript><p style="font: 16px sans-serif; padding: 24px">ClassKernel Science needs JavaScript. Please switch it on for this site.</p></noscript>
    ```

  - **Check it:** In DevTools, set the network to **Slow 4G** and reload: the line shows until the tools appear.

- [x] **POL-23: The two visit counters could load anything** (Small, tried except the counters)
  - **Where:** `src/tools/analytics.ts:25` and `:31`; the fix goes in `vite.config.ts:47-48`
  - **Problem:** The site loads scripts from Cloudflare and GoatCounter. If either were tampered with, nothing would
    limit what its script could do or where it could send data. GitHub Pages can't send security headers, but the page
    can carry a policy itself.
  - **Best fix:** Add the policy to the built page:

    ```ts
    // vite.config.ts: also add contentSecurityPolicy() to `plugins`
    const CSP = [
      "default-src 'self'",
      "script-src 'self' https://static.cloudflareinsights.com https://gc.zgo.at",
      "connect-src 'self' https://cloudflareinsights.com https://classkernel-science.goatcounter.com",
      "img-src 'self' data: blob: https://classkernel-science.goatcounter.com",
      "style-src 'self' 'unsafe-inline'",
      "media-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'none'",
    ].join("; ");

    /** Only in the built site: the dev server needs scripts inside the page. */
    function contentSecurityPolicy(): Plugin {
      return {
        name: "content-security-policy",
        apply: "build",
        transformIndexHtml: (html) =>
          html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
      };
    }
    ```

  - **Watch out for:** With this in, all 36 tools open and all 24 pictures and files I saved came out. The counters
    run only on the live site, so check both dashboards the day after. If one stops counting, the browser's console
    names the address to add. Integrity hashes (SRI) don't suit Cloudflare's script, which can change without notice.
    I believe GoatCounter offers fixed versions that support them; its help pages will say.
  - **Check it:** The live site's console shows no "Content Security Policy" messages.

- [x] **POL-24: The workflows and packages need a little upkeep** (Small, the package fix tried)
  - **Where:** `.github/workflows/test.yml:13`, `:14`, `:30`, `:31` and `:40`; `.github/workflows/tools-site.yml:32`,
    `:33`, `:40`, `:41` and `:45`; `package.json:25-34`
  - **Problem:** `npm audit` lists 3 moderate problems. All are in development tools, so none reaches a visitor. The
    obvious fix, `npm audit fix`, crashes with Node 22's npm 10. Also, the type-check needs `@types/node`, which
    `package.json` doesn't list: it's there only because another package brings it in. The workflows use actions by
    version tag, which can be moved to other code, and there's no Dependabot file to suggest updates.
  - **Best fix:** These three commands clear all 3 problems and keep the type-check working:

    ```sh
    npx npm@11 audit fix
    npx npm@11 install --save-dev @types/node@22
    npm ci && npm test && npm run build
    ```

    Then pin each action to a full commit, with its version in a comment (`uses: actions/checkout@<commit> # v…`), add
    an `.nvmrc` containing `22`, and let Dependabot suggest updates:

    ```yaml
    # .github/dependabot.yml
    version: 2
    updates:
      - package-ecosystem: npm
        directory: /
        schedule: { interval: monthly }
        groups:
          small: { update-types: [minor, patch] }
      - package-ecosystem: github-actions
        directory: /
        schedule: { interval: monthly }
    ```

  - **Check it:** `npm audit` says "found 0 vulnerabilities", and the tests pass.

- [x] **POL-25: One slow test fails at random, and there's no linter** (Small, tried)
  - **Where:** `src/plugins/registry.test.ts:76-85`; `package.json:8-16`; `tsconfig.json:19`
  - **Problem:** The test that loads every tool takes 3 to 4 seconds and has a limit of 5. It ran out of time twice
    while I was working. Once HIGH-11 is in, that would stop a deploy now and then. There's also no lint command,
    although five comments in the code switch lint rules off, and `scripts/` isn't type-checked.
  - **Best fix:** Give that test 30 seconds by ending it with `}, 30_000);`. For linting, run
    `npm install --save-dev eslint@9 typescript-eslint@8 eslint-plugin-react-hooks@5`, add `"lint": "eslint ."` to the
    scripts and to the test workflow, and use:

    ```js
    // eslint.config.js
    import tseslint from "typescript-eslint";
    import reactHooks from "eslint-plugin-react-hooks";

    export default tseslint.config(
      { ignores: ["dist", "scripts", "public"] },
      {
        files: ["src/**/*.{ts,tsx}"],
        extends: [tseslint.configs.base],
        plugins: { "react-hooks": reactHooks },
        rules: reactHooks.configs.recommended.rules,
      },
    );
    ```

  - **Watch out for:** Don't run a formatter over the shared files, or every line will clash at the next sync with
    ClassKernel.
  - **Check it:** `npm run lint` takes about 5 seconds and gives 10 warnings and no errors today.
  - **Done:** the 30-second limit first, the linter later. It allows today's 12 warnings and no more.

- [x] **POL-26: The browser tests don't run where the site lives** (Small for the path, Medium for Safari; the path
  tried)
  - **Where:** `playwright.config.ts:15` and `:28-33`; `e2e/tools-site.e2e.ts:7`, `e2e/fixtures.ts:14`,
    `e2e/analytics.e2e.ts:54`, `:142` and `:152`, `e2e/access.e2e.ts:120`, `e2e/phone.e2e.ts:45` and `:62`,
    `e2e/screens.e2e.ts:53`; `vite.config.ts:56`
  - **Problem:** The tests open the site at `/`, not at `/ClassKernel-Science/`, so a wrong file path would pass. They
    use only Chromium, while many learners have iPhones. Also, the build promises Chrome 105, but the styles need
    Chrome 111 or Safari 16.2.
  - **Best fix:** Set `baseURL` and `url` to `http://localhost:4173/ClassKernel-Science/`, start the server with
    `npx vite preview --base /ClassKernel-Science/ --port 4173 --strictPort`, and change each `"/"` in those tests to
    `"./"`. All 180 tests pass that way. Then add a WebKit project (Safari's engine) for a few key tests, and give the
    oldest supported browsers in the README.
  - **Watch out for:** The simulated microphone works only in Chromium, so leave the sound tools out of that project.
  - **Check it:** Break one file path on purpose, for example `/icons/prism.svg` in `src/tools/ToolsApp.tsx:162`. The
    tests now fail, as they should.
  - **Done:** all the browser tests run under `/ClassKernel-Science/`, and four key ones in WebKit too. The oldest Safari
    is 16.4, not 16.2: Electrolytic Cells uses a pattern that Safari 16.2 can't read (`electrolytic-cell/drawing.ts:1060`).

- [x] **POL-27: The same small parts are written several times** (Large, not tried, shared code)
  - **Where:** the number box, 8 times (`src/plugins/shared/SimControls.tsx:19`,
    `src/plugins/slope/SlopeSimulator.tsx:67`, `src/plugins/generator/GeneratorView.tsx:49`,
    `src/plugins/circuit-builder/CircuitBuilder.tsx:118`, `src/plugins/energy-profile/EnergyProfile.tsx:30`,
    `src/plugins/graph-paper/GraphPaper.tsx:23`, `src/plugins/motion-graph/MotionGraph.tsx:39`,
    `src/plugins/free-body/FreeBody.tsx:54`); the number reader, 6 times beside the good one at
    `src/plugins/numbers.ts:10`; the saved-settings code in about 16 stores
  - **Problem:** HIGH-05 has to be fixed in several places because of this. Some components are also very long:
    `CircuitBuilder.tsx` has 1 632 lines and `InductionView.tsx` 1 209.
  - **Best fix:** Point the copies at the shared versions, one tool per pull request, starting with the number box.
    Leave splitting the long files to ClassKernel: doing it here would make every later sync harder.
  - **Check it:** The browser tests for that tool pass, and its boxes take 2,5 and 1 200.
  - **Done:** the seven tools use the shared number box and number reader. All seven are in one pull request, with a
    commit for each part, because they share the same files. Plot Data keeps its own reader, which also takes 1,2E-3. The long
    files are left to ClassKernel.

- [x] **POL-28: Some text is out of date** (Small, not tried)
  - **Where and what:**
    - `README.md:35`, `docs/development.md:52` and `docs/tools-guide.md:18` say most tools are free. Today 12 of the
      36 are.
    - `SECURITY.md:1-21` is still GitHub's template, with made-up versions (5.1.x, 4.0.x). Say that only the live
      version is supported, and where to report a problem.
    - `README.md:90` and `docs/syncing-from-classkernel.md:5` give different addresses for ClassKernel. Both work;
      choose one.
    - `src/plugins/chemistry/DataSheetView.tsx:158` shows visitors a note meant for developers ("a wrong one is a
      one-line fix in src/plugins/chemistry/datasheet.ts").
    - Code comments name the CAPS or DBE documents beside the IEB: `src/plugins/chemistry/bonds.ts:11`,
      `src/plugins/chemistry/elements.ts:5`, `src/plugins/chemistry/datasheet.ts:3`,
      `src/plugins/chemistry/ions.ts:11`, `src/plugins/galvanic-cell/cell.ts:1` and
      `src/plugins/titration/chemistry.ts:10`. Visitors never see these.
  - **Best fix:** Correct the wording in one pull request. For the comments, name only the IEB data sheet and the
    Subject and Assessment Guidelines, once you've checked that the values match them.
  - **Check it:** Read the changed pages on GitHub.

- [x] **POL-29: Some packages have newer versions** (Small now, Medium later; not tried)
  - **Where:** `package.json:17-34`
  - **Problem:** Nothing is urgent. Small updates are waiting for Roboto (5.3.1), Vitest (4.1.12), Zustand (5.1.0),
    the React types and Playwright. There are also new main versions of React (19), Vite (8), TypeScript (7) and
    Vitest (5).
  - **Best fix:** Take the small updates together after POL-24. Take the main versions one at a time, starting with
    Vite and its React plugin, each in its own pull request. Leave React 19 until ClassKernel moves too.
  - **Watch out for:** Playwright's version decides which browser it downloads, so update it on its own.
  - **Check it:** All unit and browser tests pass after each one.
  - **Done:** the small updates, Vite 8 with its React plugin, TypeScript 6, Vitest 5 and Playwright 1.66, each in its own
    pull request. TypeScript 7 waits for the linter (`typescript-eslint` reads up to 6.0), and React 19 for ClassKernel.

- [x] **POL-30: A very early change of address is missed** (Small, tried)
  - **Where:** `src/tools/ToolsApp.tsx:80`, `:112` and `:141`
  - **Problem:** As it starts, the site reads its address, starts listening for changes, and writes the address of the
    open tool, in separate steps. If the address changes between two of them, the site misses the change or puts the
    old address back: the Stopwatch was asked for, but the front page stays. People will rarely notice, but it makes a
    browser test fail now and then ("Explanations: a switch in each simulation's header…"). Once HIGH-11 is in, that
    would hold up a deploy.
  - **Best fix:** Do all three before the page is first shown: change `useEffect` to `useLayoutEffect` on those three
    lines, and import it on line 1.
  - **Watch out for:** Only deleting the `ready` check on line 113 isn't enough. I tried that first, and it closed one
    gap but left the other.
  - **Check it:** Add a browser test that changes the address when the front page is first drawn, then in a
    `setTimeout` of 0, then in the next frame: the tool must open each time. I tried 12 such moments. Today's version
    missed 5 of them every time; with the fix, none was missed in 72 tries.

## Roadmap

Each step is one pull request, small enough to check in one sitting. The order puts the most harm removed for the
least work first. A few steps depend on earlier ones, and those say so.

### For every step

1. Make the change on its own branch, with the test named under **Check it**.
2. Run `npm test`, `npm run build` and `npm run test:e2e`.
3. If it's shared code, offer it to ClassKernel, or list it in `docs/syncing-from-classkernel.md`.
4. Tick the item's box in this file, in the same pull request.
5. After merging, look at the changed tool on the live site. Until step 2 is live, wait 10 minutes first (CRIT-01).

### Phase 1: Stop the harm

| Step | Do | Effort | Why here |
| --- | --- | --- | --- |
| 1 | HIGH-11, with POL-30 and the time limit from POL-25 | Small | From here on, a version that fails its tests can't go live |
| 2 | CRIT-01 | Small | Every later deploy is a chance for the blank page |
| 3 | CRIT-02 and POL-15 | Small | Microphone and sensors: the same mistake and the same fix |
| 4 | CRIT-03 | Small | Learners' graphs and gradients |
| 5 | HIGH-01 | Small | No more blank page from a damaged link |

### Phase 2: Right numbers

| Step | Do | Effort | Why here |
| --- | --- | --- | --- |
| 6 | HIGH-05 | Small | The number typed is the number used, in 22 tools |
| 7 | HIGH-06 and HIGH-07 | Small | Wrong readings in the DC Motor and the heating curve |
| 8 | HIGH-08 | Small | A teacher's saved test that won't open |
| 9 | POL-03, POL-04 and POL-19 | Small | "= NaN", empty brackets and "-0,00" on the board |

### Phase 3: Keep people's work

| Step | Do | Effort | Why here |
| --- | --- | --- | --- |
| 10 | HIGH-03 | Medium | The test timer has to be right |
| 11 | HIGH-04: the shared hook, Question Variants and Plot Data | Small | The most typing to lose |
| 12 | HIGH-04: the other tools and the privacy notice | Medium | The same hook, one or two tools at a time |
| 13 | HIGH-02 and POL-06 | Small | Needs steps 10 to 12, because it reloads the page by itself |

### Phase 4: Phones and batteries

| Step | Do | Effort | Why here |
| --- | --- | --- | --- |
| 14 | HIGH-09, steps 1 and 2 | Small | Fingers can zoom and scroll, and the graphs become readable |
| 15 | HIGH-10 | Medium | Cooler phones and longer battery life |
| 16 | POL-16 and POL-17 | Small | iPhones and older iPads |
| 17 | HIGH-09, step 3 | Large | One tool per pull request, the most used first |

### Phase 5: First visit and links

| Step | Do | Effort | Why here |
| --- | --- | --- | --- |
| 18 | POL-11 | Small | Half the stylesheet and a smaller offline copy |
| 19 | POL-07 | Small | Addresses without the `#` work |
| 20 | POL-21 and POL-22 | Small | Better shared links, and no blank wait |
| 21 | POL-23 | Small | Check the visitor counts the day after |

### Phase 6: Comfort and robustness

| Step | Do | Effort | Why here |
| --- | --- | --- | --- |
| 22 | POL-01, POL-02, POL-08, POL-09 and POL-10 | Small | Keyboard and screen-reader users |
| 23 | POL-05, POL-14, POL-18 and POL-20 | Small | Small fixes in single tools |
| 24 | POL-12 and POL-13 | Medium | One shared file, then one tool at a time |

### Phase 7: Upkeep

| Step | Do | Effort | Why here |
| --- | --- | --- | --- |
| 25 | POL-24 and the rest of POL-25 | Small | Clears the package warnings and adds a linter |
| 26 | POL-26 | Medium | Tests under the live path, then in Safari's engine |
| 27 | POL-28 | Small | Wording only |
| 28 | POL-29 | Medium | Small updates together, main versions one at a time |
| 29 | POL-27 | Large | Best done in ClassKernel first |

### Decisions for you

None of these holds up phase 1.

1. **HIGH-04:** Should typed work last until the tab is closed (my suggestion, safer on shared computers), or for
   days? **Answered:** until the tab is closed.
2. **HIGH-05:** When a value is over the limit, should the box go to the nearest allowed value (my suggestion), or
   show a message? **Answered:** the nearest allowed value, and the Inclined Plane should go up to 90°.
3. **HIGH-11:** Is it all right that a merge takes about 7 minutes to go live instead of 1? I think it's worth it.
4. **Question Variants' memo:** Should the working use the rounded values it shows?
