// The tool catalogue.
//
// Each tool is an ordinary React view, compiled into the site and loaded the
// first time it is opened. The interface says "tool"; the code says "plugin",
// as it does in ClassKernel, so tools can be shared between the two unchanged.
//
// Adding one is a few lines at the bottom of this file — see README.md.

import type { ComponentType } from "react";
import type { IconName } from "../components/Icon";

/** The headings the tools are grouped under on the front page. */
export type ToolGroupId = "classroom" | "assessment" | "physics" | "chemistry" | "sensors";

export interface ToolGroup {
  id: ToolGroupId;
  name: string;
  /** Under the heading: a short plain phrase, no full stop, that fits on one line. */
  blurb: string;
  icon: IconName;
}

/** The groups, in the order the front page shows them. The catalogue below keeps each group's tools together, in this order. */
export const TOOL_GROUPS: ToolGroup[] = [
  { id: "classroom", name: "Classroom", blurb: "Timers, clock and noise meter", icon: "school" },
  { id: "assessment", name: "Assessment Tools", blurb: "For tests, memos and practicals", icon: "assignment" },
  { id: "physics", name: "Physics", blurb: "Simulations to run in class", icon: "orbit" },
  { id: "chemistry", name: "Chemistry", blurb: "Periodic table and simulations", icon: "labs" },
  { id: "sensors", name: "Phone Sensors", blurb: "Practicals with a phone's sensors", icon: "phonelink_ring" },
];

export interface PluginManifest {
  /**
   * Stable identifier. It is the tool's address (…/#/galvanic-cells). Changing one breaks
   * bookmarks and shared links, unless the old id is added to RENAMED_TOOLS
   * (src/tools/routing.ts), which forwards it.
   */
  id: string;
  name: string;
  /** Under the name on the front page: a short plain phrase, no full stop, that fits on one line. */
  tagline: string;
  /** A paragraph on what it does and what it saves; the front page's search reads it too. */
  description: string;
  /**
   * Material Symbol for the front page. It must be one in components/Icon.tsx;
   * add it there if not.
   */
  icon: IconName;
  /** The heading it is listed under on the front page (see TOOL_GROUPS). */
  group: ToolGroupId;
  /**
   * Loads the tool's view. A dynamic import keeps each tool in its own chunk,
   * so it costs nothing until it is opened.
   */
  load: () => Promise<ComponentType>;
  /**
   * True for a tool that is about a class's records (in ClassKernel, the
   * dashboards and parent reports). There are none here; the flag is kept so
   * that such a tool, arriving with an update from ClassKernel, stays off the site.
   */
  needsClassData?: boolean;
}

/** The test timer's id; the TimerMini pop-up opens and checks it by this. */
export const TEST_TIMER_ID = "test-timer";
/** The noise meter's id; the NoiseMini pop-up opens and checks it by this. */
export const NOISE_METER_ID = "noise-meter";

export const PLUGINS: PluginManifest[] = [
  {
    id: TEST_TIMER_ID,
    name: "Test Timer",
    tagline: "Countdown with reading time",
    description:
      "A full-screen countdown for exams and timed tasks, with optional reading and writing phases, a chime at each change, and three display styles: countdown circle, hourglass or flip clock. Save reusable presets. Leave the timer and it keeps running as a small pop-up in the corner, which turns red when time is up.",
    icon: "hourglass_top",
    group: "classroom",
    load: () => import("./test-timer/TestTimer").then((m) => m.default),
  },
  {
    id: "clock",
    name: "Clock",
    tagline: "Analogue or digital wall clock",
    description:
      "A full-screen clock for the classroom wall: a round analog face or the test timer's flip digits, 24- or 12-hour, with or without seconds and the date. Follows the app's time zone or any other you pick. Nothing is saved to your data; this computer just remembers the face and options you last chose.",
    icon: "schedule",
    group: "classroom",
    load: () => import("./clock/ClockView").then((m) => m.default),
  },
  {
    id: "stopwatch",
    name: "Stopwatch",
    tagline: "Stopwatch with lap times",
    description:
      "A big LED-style stopwatch to hundredths of a second for practicals and races: start, pause, lap and restart, by button or with the Space, L and R keys. Laps are listed with their split and running total, the fastest and slowest marked. Keeps running if you leave the screen; nothing is saved.",
    icon: "timer",
    group: "classroom",
    load: () => import("./stopwatch/StopwatchView").then((m) => m.default),
  },
  {
    id: NOISE_METER_ID,
    name: "Noise Meter",
    tagline: "Live noise level with a limit",
    description:
      "Listens through the computer's microphone and shows the room's noise as a percentage of a limit you set (100 % = at the limit), with the dB(A) reading under it, a green / amber / red bar on the same scale and a graph of the last 5 minutes. When the class stays over the limit the screen flashes red with a “TOO LOUD” banner until it settles. It keeps listening when you go to another screen, with a small pop-up in the corner, until you press Stop. Can be calibrated against a phone sound-meter app. Nothing is recorded or saved.",
    icon: "graphic_eq",
    group: "classroom",
    load: () => import("./noise-meter/NoiseMeter").then((m) => m.default),
  },
  {
    id: "graph-paper",
    name: "Graph Paper",
    tagline: "Printable axes and grids",
    description:
      "Generates graph paper and axes to your own dimensions — block size in mm, minor squares, line weights, arrows, tick marks and colours — with a live preview. Saves a 300 dpi PNG that drops into Word or a worksheet at exactly the size shown.",
    icon: "grid_on",
    group: "assessment",
    load: () => import("./graph-paper/GraphPaper").then((m) => m.default),
  },
  {
    id: "plot-data",
    name: "Plot Data",
    tagline: "Plot, fit and read the gradient",
    description:
      "Type or paste a table of readings and get the plotted graph: crosses for the points, a least-squares line of best fit, and its gradient, y-intercept and R² — with the option to force the line through the origin. Saves a 300 dpi PNG for a practical write-up or a memo.",
    icon: "show_chart",
    group: "assessment",
    load: () => import("./practical-graph/PracticalGraph").then((m) => m.default),
  },
  {
    id: "kinematic-graphs",
    name: "Kinematic Graphs",
    tagline: "Position, velocity, acceleration",
    description:
      "Describe a journey a stage at a time — how long it lasts, how fast it ends — and get the position, velocity and acceleration graphs derived from it, so the three can never contradict each other. Leave any of them blank for the question version and draw them all for the memo. Saves a 300 dpi PNG.",
    icon: "speed",
    group: "assessment",
    load: () => import("./motion-graph/MotionGraph").then((m) => m.default),
  },
  {
    id: "free-body-diagrams",
    name: "Free-Body Diagrams",
    tagline: "Forces on up to three objects",
    description:
      "Draws free-body diagrams the way the papers want them: each object a dot, every force an arrow pointing away from it, drawn to one scale and labelled Fg, FN, Ff, T or F (or in words). Up to three objects side by side, for connected bodies and pulleys, starting from a lift, a box pulled at an angle, a hanging mass or two blocks joined by a string. Set each force's size and direction; a force at an angle can show its components as dashed arrows. The question version leaves out the values; the memo writes them in. Saves a 300 dpi PNG.",
    icon: "open_with",
    group: "assessment",
    load: () => import("./free-body/FreeBody").then((m) => m.default),
  },
  {
    id: "energy-profiles",
    name: "Energy Profiles",
    tagline: "Ea, ΔH and catalysed paths",
    description:
      "Draws the potential energy diagram for a reaction: exothermic or endothermic, from the energies of the reactants, the activated complex and the products, with the activation energy and ΔH marked as arrows and, if you like, a lower catalysed path. Axis labels are yours to change. The question version leaves the arrows and values for the class to add; the memo shows them all. Saves a 300 dpi PNG.",
    icon: "elevation",
    group: "assessment",
    load: () => import("./energy-profile/EnergyProfile").then((m) => m.default),
  },
  {
    id: "question-variants",
    name: "Question Variants",
    tagline: "New numbers, with memo answers",
    description:
      "Write a calculation question once, with blanks such as {m} and {F} where the numbers go, give each blank a range, and write the formula for each answer (a = F / m). It makes as many versions as you need, each with its own numbers, and works out every answer, so different classes or rows can write different papers with one memo. Starts from ready-made examples in the papers' style. Downloads a Word document with the versions and the memo.",
    icon: "shuffle",
    group: "assessment",
    load: () => import("./question-variants/QuestionVariants").then((m) => m.default),
  },
  {
    id: "inclined-plane",
    name: "Inclined Plane",
    tagline: "Forces on a block on a slope",
    description:
      "Set up an inclined-plane question — the block's mass, the angle, μₛ and μₖ (or frictionless), an applied force parallel to the slope or at an angle to it, a starting push, or a hanging mass over a pulley at the top — and run it: the block stays put while static friction can hold it, or slides, speeds up, slows down and stops, exactly as Fnet = ma says. Tilt the slope until it slips (tan θ = μₛ) or cut the string mid-run. Beside the picture, the free-body diagrams drawn the IEB way (a dot, arrows away from it, to scale, labelled Fg, FN, Ff or in words) with the weight resolved along the slope; under it a velocity–time graph and the memo: the components of the weight, the normal force, static or kinetic friction and why, Newton's second law for each body and where it stops. Examples follow the papers' slope questions. Question mode hides the numbers; Show to class fills the screen. Saves the sketch and the diagrams as 300 dpi PNGs; nothing is saved to your data.",
    icon: "signal_cellular_0_bar",
    group: "physics",
    load: () => import("./slope/SlopeSimulator").then((m) => m.default),
  },
  {
    id: "collisions",
    name: "Collisions",
    tagline: "Trolley collisions and momentum",
    description:
      "Two trolleys on a frictionless track, A on the left and B on the right. Choose what happens — they stick together, an elastic collision, A's velocity after is given (as the papers usually give it), a spring pushes them apart, or A bounces off a fixed end stop (the impulse on one trolley, Δp = FΔt) — with their masses, velocities and the contact time, or start from an example. Run it and watch them collide, slowed down through the contact, with their velocity arrows; the graphs draw velocity and momentum against time (the total momentum a flat line) and the force on each during the contact, equal and opposite, the area under it — the impulse — shaded, with the average force Δp/Δt. Compare at double the contact time keeps the first force graph dashed: the same area, half the height. The memo works it the IEB way: a sign convention (right or left positive), Σp before = Σp after solved for the unknown, the kinetic energy before and after to decide elastic or inelastic, Δp of each, and the impulse and average force with Newton's third law; it says when the numbers can't happen (A passing through B, or kinetic energy gained in a collision). Question mode hides what happens after; Show to class fills the screen. Saves the sketch and the graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "compare_arrows",
    group: "physics",
    load: () => import("./collisions/CollisionsView").then((m) => m.default),
  },
  {
    id: "trampoline",
    name: "Trampoline",
    tagline: "Projectile motion, graphed",
    description:
      "A child bounces on a trampoline, holding a teddy above the head or at the chest, and lets go of it — when you press the button, or at a chosen moment: at the top of the bounce, halfway down or up, as the feet touch or leave the mat, or at the lowest point with the mat stretched. Once let go the teddy keeps the child's velocity and falls freely with g = 9,8 m·s⁻², whatever its mass: let go on the way up, it rises first. The mat is springy (the child sinks in and is pushed back up, with the time on the mat and the mat's force) or bounces instantly, as the papers draw a bounce; the soft teddy bounces on it too, lower each time, until it lies still. Beside the picture, the position–time, velocity–time and acceleration–time graphs for both, on one time axis: the two lines lie on top of each other while both are in the air, and part when the child lands. The memo works it the IEB way with a sign convention (upwards or downwards positive) and the equations of motion: the velocity at letting go, the time to the highest point and its height, and the speed and time at which the teddy reaches the mat. Slow the run down, or step it on or back a millisecond at a time to choose the exact moment; Question mode hides the answers; Show to class fills the screen. Saves the picture and the graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "sports_gymnastics",
    group: "physics",
    load: () => import("./trampoline/TrampolineView").then((m) => m.default),
  },
  {
    id: "energy-track",
    name: "Energy on a Track",
    tagline: "Mechanical energy and friction",
    description:
      "A cart let go on a track you shape, for G10 and G12. Pick a track — a valley, two valleys, a ramp and a flat, or a hill that may be too high — or drag its points up and down into your own, and drag the cart to where it's let go. G10: with no friction, Ep = mgh turns into Ek = ½mv² and back, and the mechanical energy Em = Ep + Ek stays the same, so the cart rises back to its starting height and no higher. G12: add friction and it does negative work, so each swing ends lower until the cart comes to rest in a dip, and W_nc = ΔEk + ΔEp. Watch the energy as bars, against position (the track's shape as Ep, with Ek the gap up to Em) or against time; the cart shows its height and velocity, and the working goes from the release to now with g = 9,8 m·s⁻². Change the mass, the friction and where it's let go; slow motion for the class. Question mode hides the answers; Show to class opens teacher mode. Saves the picture and the graph as 300 dpi PNGs; nothing is saved to your data.",
    icon: "landscape",
    group: "physics",
    load: () => import("./energy-track/EnergyTrack").then((m) => m.default),
  },
  {
    id: "ac-generator",
    name: "AC Generator",
    tagline: "Φ, ΔΦ/Δt and emf against time",
    description:
      "An AC generator with slip rings, or a DC one with a split-ring commutator, drawn the way the papers draw it: a coil between N and S, brushes to the terminals X and Y and a centre-zero meter, with a view along the axis showing the coil, the normal, θ and the induced current (⊙ / ⊗). Turn it steadily at a chosen speed and direction, or drag the crank to turn it by hand — fast, slow, backwards or not at all — and the flux (Φ = BA cos θ), the rate of change of flux and the emf (emf = −N ΔΦ/Δt) are drawn as it turns — against time, or against the angle of rotation over one or two turns — with the moments the coil is perpendicular or parallel to the field marked. Keep a set of graphs dashed and compare — Compare at half speed does it in one go: half the peak, and twice the period against time but the same against the angle. Notes beside it give Faraday's and Lenz's laws in the SAG's words. Saves the generator and the graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "wind_power",
    group: "physics",
    load: () => import("./generator/GeneratorView").then((m) => m.default),
  },
  {
    id: "dc-motor",
    name: "DC Motor",
    tagline: "Forces on a coil, and the split ring",
    description:
      "A DC motor for G12, drawn the way the papers draw it: a coil between N and S, a split-ring commutator with its brushes, a switch, an ammeter and a battery, and beside it the coil seen along its axis, its sides marked ⊙ or ⊗ with the current and the force on each side drawn. Close the switch and the forces (F = NBIL on each side) turn the coil; the split ring reverses the current every half turn, so it keeps turning the same way. Change the voltage, the coil's resistance, the field, the turns and the coil's size, add a load or friction, reverse the battery or swap the poles, and watch the force, the turning effect and the speed change; switch on back emf to see why a real motor's current falls as it speeds up. Graphs of the torque against the angle turned (with the slip-ring torque dashed beside it), and of the speed and the current against time. Show the right-hand rule or Fleming's left-hand rule for one side. Slow it down 10 to 250 times, pause it, and step on or back a millisecond, ten or a tenth of a second at a time. The working step by step, key points and questions for the class; Question mode hides the forces, the readings and the answers; Show to class opens teacher mode, with the motor as big as it fits beside the graph, big readouts and sliders. Saves the motor and the graph as 300 dpi PNGs; nothing is saved to your data.",
    icon: "rotate_right",
    group: "physics",
    load: () => import("./motor/MotorView").then((m) => m.default),
  },
  {
    id: "faradays-law",
    name: "Faraday's Law",
    tagline: "Magnets, coils and induced emf",
    description:
      "The G12 induction practicals on the board, in three tabs. Magnet and coil: drag a bar magnet in and out of a coil of 100 to 1 000 turns joined to a centre-zero galvanometer (150 mV or 1 500 mV), or let the buttons push it in, pull it out or stop it, slowly or fast, with the N- or S-pole facing the coil, a weak, medium or strong magnet, and a position slider; every action is logged with the needle's deflection, the induced poles at the coil's ends show Lenz's law, the ⊕ charges show the conventional current, and the emf is drawn against time. Drop through a coil: a magnet dropped N-pole down through coils of 200, 400 and 800 turns, the voltage sensor's trace with its two peaks of opposite sign (the second larger), three trials per coil into the results table with their average, and the average peak emf plotted against N — with Parts 2 and 3 (a stronger magnet, a higher drop) and a warning when the test stops being fair. Mutual induction: two coils on a soft-iron ring, the primary on DC with a switch or on (slowed) AC, the secondary on a galvanometer, with the primary current and the secondary emf drawn against time. The memo explains each observation with Faraday's and Lenz's laws. Question mode hides the numbers and explanations but leaves what the class can see; Show to class fills the screen. Saves the pictures and graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "electric_meter",
    group: "physics",
    load: () => import("./induction/InductionView").then((m) => m.default),
  },
  {
    id: "circuits",
    name: "Circuits",
    tagline: "Build circuits, read the meters",
    description:
      "Draw a circuit the way the exam papers do — black-and-white IEC symbols on a grid: cells and batteries (with internal resistance), resistors, lamps, rheostats, ammeters, voltmeters, switches, fuses, diodes and LEDs — or start from an example (series and parallel lamps, internal resistance, two switches, a rheostat, diodes, a fuse, meters connected wrongly, a filament lamp whose resistance rises as it heats up — the non-ohmic one, which resistor gets hottest, an LED and its series resistor). Run it and every ammeter and voltmeter shows its reading, each lamp glows with the power it uses, and the current moves round the wires (conventional or electron flow). Time runs from switch-on, slowed down or sped up (×0,01 to ×100): the resistors warm from blue to red with the power they convert, a filament lamp's resistance rises as it heats (one switch makes the whole circuit ohmic or non-ohmic), and an LED lights once its pd reaches about 2 V and burns out without a resistor. Tap a switch to open or close it, slide the rheostat, change any value and watch the readings follow. Under the circuit, the memo: each meter, the cell's terminal voltage and lost volts, V, I and P for every part, and each resistor's temperature. Question mode hides the readings; Show to class fills the screen. Saves the diagram as a 300 dpi PNG for a paper, with or without the readings, and the circuit itself as a file to open again. Nothing is saved to your data; this computer remembers the circuit you were last working on.",
    icon: "electrical_services",
    group: "physics",
    load: () => import("./circuit-builder/CircuitBuilder").then((m) => m.default),
  },
  {
    id: "photoelectric-effect",
    name: "Photoelectric Effect",
    tagline: "Photoelectric effect and spectra",
    description:
      "A vacuum photocell for the board: choose the metal (or type a paper's work function) and the light — its wavelength or frequency, and its intensity — and watch the photons arrive and the photoelectrons leave for the collector, or nothing happen below the threshold frequency however bright the light. A microammeter reads the photocurrent. Beside it, the graphs the papers ask about: Eₖ(max) against frequency (gradient h, f₀ on one axis and −W₀ on the other, with a second metal's parallel line to compare) and Eₖ(max) and the current against intensity. The memo works it all with the data sheet's constants — nm to m, f = c/λ, E = hf, eV to J, f₀ and λ₀, E = W₀ + Eₖ(max), v_max and the stopping voltage: make the battery negative until the current just drops to zero, and eV_s = Eₖ(max). A second tab, Emission spectra, has hydrogen's energy-level diagram: tap a level to excite the electron or make it fall, or run the discharge tube, and the photon given out and its line on the spectrum appear, with the working; and the line spectra of hydrogen, helium, neon, sodium and mercury tubes beside a filament lamp's continuous spectrum, with a mystery tube to identify. Question mode hides the answers; Show to class fills the screen. Saves the pictures and graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "flare",
    group: "physics",
    load: () => import("./photoelectric/PhotoelectricView").then((m) => m.default),
  },
  {
    id: "fields",
    name: "Fields",
    tagline: "Electric and gravitational fields",
    description:
      "Point charges or masses on a grid for the board, with their field lines traced live: from + to − for charges, inwards for masses, with the neutral point between like charges. Drag them about, or start from the papers' classics — one charge, like and unlike pairs, three charges in a line or at right angles, two or three masses, the Earth and the Moon. Choose what to work out: the field at a point P, or the net force on one of them. Each contribution is drawn from the point it acts on, added tail to head, with the net in black; the distances are dimensioned. The memo works it with the data sheet's constants — Coulomb's law or Newton's law of universal gravitation for each, then the net on a line with a positive direction, or at right angles with Pythagoras and tan θ, or by components. Beside it, F against r and F against 1/r² for one pair: twice as far, a quarter. A planet tab puts an object on the Earth, the Moon or any planet, or up to 3R above it: g = GM/r², its weight, its unchanging mass, and g on every planet compared. Question mode hides the answers; Show to class fills the screen. Saves the board and the graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "blur_circular",
    group: "physics",
    load: () => import("./fields/FieldsView").then((m) => m.default),
  },
  {
    id: "refraction",
    name: "Refraction and TIR",
    tagline: "Snell's law, θc and fibres",
    description:
      "Light crossing a boundary, for G11 optics, in four set-ups. A flat boundary: choose the two media (air, water, Perspex, glass or diamond) and drag the ray to any angle of incidence; it refracts by Snell's law, n₁ sin θ₁ = n₂ sin θ₂, towards the normal or away from it, with a fainter reflected ray (as bright as Fresnel's equations make it), and past the critical angle all of it reflects: total internal reflection. The semicircular block practical: aim a ray at the centre of the block through its flat face or its curved side, read both angles off the protractor, record five or six readings and plot sin θ(air) against sin θ(glass), whose gradient is the refractive index; through the curved side, find the critical angle. An optical fibre: light zigzags along the core by TIR, or leaks out into the cladding when it enters too steeply, with the acceptance angle. A prism: white light splits into a spectrum, violet bent most, or light of one colour isn't split. The graph beside it changes with the set-up, and the working uses n = c/v, Snell's law and sin θc = n₂/n₁. Question mode hides the answers; Show to class opens teacher mode. Saves the picture and the graph as 300 dpi PNGs; nothing is saved to your data.",
    icon: "details",
    group: "physics",
    load: () => import("./refraction/Refraction").then((m) => m.default),
  },
  {
    id: "wave-machine",
    name: "Wave Machine",
    tagline: "Waves, pulses and superposition",
    description:
      "A rope 10 m long for G10 waves, in four modes. Waves: a continuous transverse wave with its crests and troughs, or a longitudinal one along a spring with its compressions and rarefactions; change the frequency, the speed and the amplitude and watch v = fλ, with λ and the amplitude marked. Pulses: send a pulse from each end — up or down, big or small — and watch them meet: where they overlap the displacement is the sum of theirs, constructive or destructive, and afterwards each carries on unchanged. Reflection: a pulse comes back inverted from a fixed end, and the same way up from a free one. Standing waves, as an extension: nodes and antinodes, and the two travelling waves that make them, for the first six harmonics. A red particle shows that the rope only moves up and down (or back and forth) while the energy travels; the graph is displacement against position, or the red particle's displacement against time with its period. Slow it down up to 10 times, pause it, and step on or back half a second, a tenth of a second, ten milliseconds or one at a time. Question mode hides the answers; Show to class opens teacher mode. Saves the picture and the graph as 300 dpi PNGs; nothing is saved to your data.",
    icon: "waves",
    group: "physics",
    load: () => import("./wave-machine/WaveMachine").then((m) => m.default),
  },
  {
    id: "periodic-table",
    name: "Periodic Table",
    tagline: "Tap an element for its details",
    description:
      "An interactive periodic table for the board: the data sheet's symbols, masses and electronegativities, coloured by group (alkali metals, halogens, noble gases…), by state at room temperature or by metal / non-metal, with highlights for the diatomic, ferromagnetic and radioactive elements. A simplified view shows the first 20 elements and the ones the course keeps meeting. Tap an element for its shell diagram, Aufbau diagram, electron configuration in spdf notation, electronegativity, ionisation energies, melting and boiling points, oxidation states and notes. A second tab, Substances & bonds, draws the common inorganic and organic substances with their bonds, average bond enthalpies and δ+ / δ− polarity; a third, Polyatomic ions, lists the syllabus table and the usual extras with Lewis diagrams, formal charges, the salts they form and their solubility. Then a Quiz on all of it, the data sheet's tables (tap two half-reactions to make a cell) and an equation balancer with reaction types and oxidation numbers. Show to class fills the screen. Nothing is saved to your data.",
    icon: "table_chart",
    group: "chemistry",
    load: () => import("./chemistry/ChemistryReference").then((m) => m.default),
  },
  {
    id: "collision-theory",
    name: "Collision Theory",
    tagline: "Reaction rate and Maxwell–Boltzmann",
    description:
      "A metal reacting with an acid — or hydrogen peroxide decomposing, with MnO₂, CuSO₄, lead or copper added to find the catalyst — seen as particles: the acid's particles move through the solution, each with its reactive end, glowing when it has at least the activation energy, and hit the metal at the bottom of the beaker. A collision with enough energy and the right orientation is effective — the metal atom dissolves and a bubble of gas forms; the others bounce off, marked as not enough energy or the wrong way round. Change the temperature, the acid's concentration, the surface area of the metal (one lump, six pieces or a powder, the same mass each way) or add a catalyst, and watch the rate change. Beside it, the Maxwell–Boltzmann distribution drawn from the beaker's own particles, with Eₐ (and the catalyst's lower Eₐ) and the particles beyond it shaded, and the gas formed against time, levelling off when the limiting reagent runs out, with the initial rate as the gradient of the first few seconds. Keep one run dashed, change one condition and run again to compare the curves; the notes explain the difference by collision theory. Question mode hides the explanations; Show to class fills the screen. Saves the beaker and the graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "bubble_chart",
    group: "chemistry",
    load: () => import("./reaction-rates/ReactionRates").then((m) => m.default),
  },
  {
    id: "chemical-equilibrium",
    name: "Chemical Equilibrium",
    tagline: "Le Chatelier, Kc and the graphs",
    description:
      "A reversible reaction in a closed system, seen as particles and as the two graphs the papers ask about. Choose a reaction — N₂O₄ ⇌ 2NO₂ (colourless and brown), H₂ + I₂ ⇌ 2HI (purple iodine), the Haber process N₂ + 3H₂ ⇌ 2NH₃, or cobalt chloride in solution (pink and blue) — and its starting amounts, volume and temperature, and watch the forward and reverse rates become equal: a dynamic equilibrium, with the particles still reacting both ways. Then disturb it: add or remove a substance, heat or cool it, halve or double the volume of the syringe, add a catalyst, or add hydrochloric acid, water or silver nitrate to the cobalt solution. Each change is marked on the concentration–time and rate–time graphs, and the notes explain it by Le Chatelier's principle: which reaction is favoured and why, what happens to Kc, and what each graph shows. Readouts give the amounts and concentrations, Kc at this temperature and Qc now; once it settles, the memo sets out the Kc calculation as a table of initial, change and equilibrium amounts. Question mode hides the explanations and what each change was; Show to class fills the screen. Saves the picture and the graphs as 300 dpi PNGs; nothing is saved to your data.",
    icon: "balance",
    group: "chemistry",
    load: () => import("./equilibrium/ChemicalEquilibrium").then((m) => m.default),
  },
  {
    id: "ph-curves",
    name: "pH Curves",
    tagline: "Acid–base titration curves",
    description:
      "A titration on the board: choose what goes in the burette and the flask (HCl, HNO₃, H₂SO₄, HF, ethanoic, methanoic, oxalic, phosphoric and carbonic acids; NaOH, KOH, Ba(OH)₂, Ca(OH)₂, Mg(OH)₂, ammonia, sodium carbonate, sodium hydrogen carbonate; water), their concentrations and the flask's volume, and an indicator (methyl orange, bromothymol blue, phenolphthalein, litmus and others, or universal indicator). Run titrant in a drop at a time, by a measured volume or with the tap open, and watch the flask's colour and the pH graph against volume added. The memo gives the mole ratio, the equivalence volumes and pH, and which indicator suits; an Unknown mode hides the flask's concentration for the class to find. Record each titre as at the bench — a rough one, then accurate ones until two agree within 0,10 cm³ — and the average of the concordant titres gives the concentration. Keeps going if you leave the screen; nothing is saved.",
    icon: "colorize",
    group: "chemistry",
    load: () => import("./titration/Titration").then((m) => m.default),
  },
  {
    id: "galvanic-cells",
    name: "Galvanic Cells",
    tagline: "A galvanic cell at work",
    description:
      "An animated galvanic cell for the board. Pick the two half-cells from the standard electrode potentials table and watch the electrons in the wire, the ions in the solutions and the salt bridge, and the voltmeter reading. Change a concentration, the temperature or the electrolyte, or take the salt bridge out, and the reading follows the Nernst equation. Connect a resistor and an ammeter across the cell and the voltmeter reads the terminal pd, less than the EMF by the lost volts; the electrodes' area (strip, foil or mesh) and a saturated or diluted salt bridge change the internal resistance, not the EMF; Run the cell and it discharges to equilibrium. Under the picture, the memo: half-reactions, net equation, E°cell, cell notation, the Nernst working, the internal resistance and the usual exam points. Question mode hides the answers; Show to class fills the screen. Saves a PNG of the picture; nothing is saved to your data.",
    icon: "battery_charging_full",
    group: "chemistry",
    load: () => import("./galvanic-cell/GalvanicCell").then((m) => m.default),
  },
  {
    id: "electrolytic-cells",
    name: "Electrolytic Cells",
    tagline: "Electrolysis: products and amounts",
    description:
      "An electrolytic cell for the board: a DC supply and an ammeter, one beaker and two electrodes. Choose a set-up — CuCl₂ or CuSO₄ with carbon electrodes, copper electrodes, refining impure copper (with the anode sludge), copper-, silver- or nickel-plating a spoon, brine in the chlor-alkali membrane cell, dilute NaCl, acidified water with the gases collected (2 : 1), KI, brine with universal indicator, molten NaCl, molten PbBr₂ or molten ZnCl₂ — or pick your own electrolyte, concentration and electrodes, and the tool works out what is reduced and oxidised from the standard electrode potentials (concentrated chloride gives Cl₂, dilute gives O₂). Switch on and watch the electrons, the ions moving to the electrodes, the bubbles, the metal plating out, the anode dissolving and the colour fading; set the current — or the voltage, raising it until bubbles appear at the decomposition voltage — and switch off after a set time. Universal indicator shows the solution turning basic at the cathode and acidic (or bleached) at the anode. Under the picture, the memo: the competing species at each electrode and why one wins, the half-reactions and net equation, the least voltage needed and Faraday's law (Q = It, n(e⁻), the mass plated and the gas volume at STP), with the usual exam points. Question mode hides the answers but leaves what the class can see; Show to class fills the screen. Saves a PNG of the picture; nothing is saved to your data.",
    icon: "bolt",
    group: "chemistry",
    load: () => import("./electrolytic-cell/ElectrolyticCell").then((m) => m.default),
  },
  {
    id: "particle-model",
    name: "Particle Model",
    tagline: "States, heating curves and diffusion",
    description:
      "The particle model of matter for G08–G09, as moving particles. States: a solid, a liquid and a gas side by side — a regular pattern vibrating in place, jumbled particles sliding past each other, fast ones far apart — with one particle's path traced, the forces between neighbours drawn, and lids that squash the gas but not the solid or the liquid, beside a table that compares the three. Heating and cooling: 100 g of water, ethanol or stearic acid in a sealed box on a heater, the particles leaving the pattern as it melts and escaping as it boils, with a thermometer and the temperature–time graph: the flat parts labelled, their lengths from the specific heat capacities and latent heats; turn it to Cool for the cooling curve. Diffusion: two gases mixing when the partition is lifted, ink spreading through water, and NH₃ and HCl meeting in a tube to form the white ring nearer the HCl end, each faster when hotter, with a graph to compare two runs. Gas pressure: a syringe and a gauge in kPa, the pressure from the particles' own hits on the walls; heat it, push the plunger in or add gas. Key points in plain words and questions for the class with their answers; Question mode hides the names, the readings and the answers; Show to class fills the screen. Saves each picture and graph as a 300 dpi PNG; nothing is saved to your data.",
    icon: "grain",
    group: "chemistry",
    load: () => import("./particle-model/ParticleModel").then((m) => m.default),
  },
  {
    id: "limiting-reactants",
    name: "Limiting Reactants",
    tagline: "Limiting and excess reactants",
    description:
      "Limiting and excess reactants for G11, as particles that meet and react. Start with a warm-up: a double scull needs 1 boat, 2 rowers and 4 oars, so set how many of each you have, predict which part runs out first, and watch the crews build, with the leftovers set aside. Then the reactions — H₂ and O₂, N₂ and H₂, CH₄ burning, Mg and Zn with HCl, AgNO₃ with NaCl and Na with Cl₂ — with the amounts as particles, moles or grams: predict the limiting reactant, press React, and the molecules meet in the ratio of the equation while the excess is left over, outlined. A bar chart shows each substance before and after, and the working is set out step by step as a memo — n = m/M, the mole ratio, the limiting reactant, the product, the excess and the percentage yield — using the molar masses on the data sheet. Question mode hides the answers; Show to class opens teacher mode, with the picture as big as it fits beside the graph, big readouts and sliders. Saves the picture and the graph as 300 dpi PNGs; nothing is saved to your data.",
    icon: "experiment",
    group: "chemistry",
    load: () => import("./limiting/LimitingReactants").then((m) => m.default),
  },
  {
    id: "gas-laws",
    name: "Gas Laws",
    tagline: "Boyle, Charles and the pressure law",
    description:
      "A virtual practical for the gas laws, G11. A syringe of gas stands in a water bath, sealed to a pressure sensor, with its particles moving inside. For Boyle's law the bath keeps the temperature while you push or pull the plunger; for Charles' law the plunger slides freely, so the pressure stays at atmospheric, while you heat the bath; for the pressure law the plunger is clamped. Record readings into a table, with the independent, dependent and controlled variables named, and plot them — p against V and against 1/V, V and p against θ and against T — with a line of best fit extended back to about −273 °C, absolute zero. It warns when a test isn't fair, can add small errors as a real practical has, and the working applies the law from the first reading to now and finds the amount of gas from pV = nRT, with R = 8,31 J·K⁻¹·mol⁻¹. Question mode hides the answers; Show to class opens teacher mode. Saves the picture and the graph as 300 dpi PNGs; nothing is saved to your data.",
    icon: "compress",
    group: "chemistry",
    load: () => import("./gas-laws/GasLaws").then((m) => m.default),
  },
  {
    id: "molecular-shape",
    name: "Molecular Shape",
    tagline: "VSEPR shapes and polar molecules",
    description:
      "The shapes of molecules and their polarity for G11, as a ball-and-stick model you can turn. Pick a molecule — CO₂, BeCl₂ and HCN, BF₃ and CH₂O, CH₄, CCl₄, CH₃Cl and CHCl₃, NH₃ and PCl₃, H₂O and OF₂, PCl₅ and SF₆ — or build one from its bonding pairs and lone pairs (AX₂E₂ and the rest). The model shows the lone pairs as lobes on the central atom, the bond angle, δ+ and δ− on each atom, each polar bond's dipole as a crossed arrow and the net dipole, or that the dipoles cancel, beside the name of the shape: linear, trigonal planar, tetrahedral, trigonal pyramidal, angular, trigonal bipyramidal or octahedral. A chart shows the atoms' electronegativities from the data sheet and each bond's difference on the polarity scale, and the working goes from the valence electrons to the lone pairs, the shape and the verdict. Question mode hides the answers; Show to class opens teacher mode. Saves the model and the chart as 300 dpi PNGs; nothing is saved to your data.",
    icon: "hub",
    group: "chemistry",
    load: () => import("./molecular-shape/MolecularShape").then((m) => m.default),
  },
  {
    id: "tilt-meter",
    name: "Tilt Meter",
    tagline: "Ramp angle and μₛ",
    description:
      "Turns a phone into an angle meter for the friction practical. Zero it on the bench, lay it on the ramp and raise the ramp slowly until the block starts to slide: it reads the angle to the horizontal and tan θ, with a bubble level, and keeps the largest angle. Keep this trial records it with μₛ = tan θ; repeat for an average. Uses the phone's accelerometer; on a laptop it shows a QR code to open it on a phone. The trials stay on the phone, until you close the tab.",
    icon: "square_foot",
    group: "sensors",
    load: () => import("./tilt-meter/TiltMeter").then((m) => m.default),
  },
  {
    id: "motion-sensor",
    name: "Motion Sensor",
    tagline: "Acceleration, lifts and free fall",
    description:
      "Reads a phone's accelerometer about 60 times a second and draws the acceleration–time graph as it happens. In a lift it shows the acceleration up or down and the apparent weight of a person of the mass you type in (m(g + a)), and says so in free fall; along the phone, it follows a trolley speeding up, slowing down or colliding. Record a run, then save the graph as a PNG or the readings as a CSV for a spreadsheet or Plot Data. On a laptop it shows a QR code to open it on a phone.",
    icon: "vibration",
    group: "sensors",
    load: () => import("./motion-sensor/MotionSensor").then((m) => m.default),
  },
  {
    id: "magnetic-compass",
    name: "Magnetic Compass",
    tagline: "A current deflects the needle",
    description:
      "A compass on a phone, for Oersted's experiment: lay the phone flat under a straight wire running north–south, set zero, and switch on the current. The needle swings, and the deflection is read in degrees, with the largest swing each way; reverse the current and it swings the other way. Uses the phone's compass, so it reads the direction of the field, not its strength. On a laptop it shows a QR code to open it on a phone. Nothing is recorded or saved.",
    icon: "explore",
    group: "sensors",
    load: () => import("./magnetic-compass/MagneticCompass").then((m) => m.default),
  },
  {
    id: "pitch-meter",
    name: "Pitch Meter",
    tagline: "Pitch in Hz and the Doppler effect",
    description:
      "Listens through a phone's (or a computer's) microphone and reads the pitch of a steady note in Hz — a tuning fork, a buzzer or a signal generator — with a graph of the frequency against time. For the Doppler effect, swing a buzzer on a string or carry it past: the highest and lowest pitch are kept, and the source's frequency and speed are worked out from them with the speed of sound you set (340 m·s⁻¹ to start with). Nothing is recorded or saved.",
    icon: "music_note",
    group: "sensors",
    load: () => import("./pitch-meter/PitchMeter").then((m) => m.default),
  },
];

export function pluginById(id: string): PluginManifest | undefined {
  return PLUGINS.find((p) => p.id === id);
}

/** The tools that work without any class data: the ones on the site. */
export function webTools(): PluginManifest[] {
  return PLUGINS.filter((p) => !p.needsClassData);
}

/** The front page: each group with its tools, in catalogue order; a group with none is left out. */
export function webToolGroups(): Array<ToolGroup & { tools: PluginManifest[] }> {
  const tools = webTools();
  return TOOL_GROUPS.map((g) => ({ ...g, tools: tools.filter((t) => t.group === g.id) })).filter((g) => g.tools.length > 0);
}

export function toolGroup(id: ToolGroupId): ToolGroup {
  return TOOL_GROUPS.find((g) => g.id === id) ?? TOOL_GROUPS[0];
}
