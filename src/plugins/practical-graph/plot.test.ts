import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLOT,
  PlotSettings,
  Reading,
  axisCaption,
  computePlotLayout,
  describeFit,
  fileNameFor,
  fitLine,
  fitSegment,
  crossesZero,
  gradientUnit,
  hasPairs,
  parseReading,
  parseReadings,
  project,
} from "./plot";

const plot = (patch: Partial<PlotSettings> = {}): PlotSettings => ({ ...DEFAULT_PLOT, ...patch });

/**
 * Ohm's law: V (y, in V) against I (x, in A). Worked exactly, the line through
 * them meets the origin — mean V 1,76 = gradient 5,028… × mean I 0,35 — but in
 * floating point the intercept comes out as −4,44 × 10⁻¹⁶.
 */
const OHM: Reading[] = [
  { x: 0.1, y: 0.52 },
  { x: 0.2, y: 0.98 },
  { x: 0.3, y: 1.53 },
  { x: 0.4, y: 1.97 },
  { x: 0.5, y: 2.55 },
  { x: 0.6, y: 3.01 },
];

describe("line of best fit", () => {
  it("recovers the gradient and intercept of a line the readings lie on", () => {
    // y = 3x + 2, exactly.
    const points: Reading[] = [1, 2, 3, 4].map((x) => ({ x, y: 3 * x + 2 }));
    const fit = fitLine(points)!;
    expect(fit.gradient).toBeCloseTo(3, 10);
    expect(fit.intercept).toBeCloseTo(2, 10);
    expect(fit.r2).toBeCloseTo(1, 10);
    expect(fit.n).toBe(4);
  });

  it("fits scattered readings by least squares", () => {
    // Worked by hand: Sxy = 6, Sxx = 10, Syy = 6 about (3, 4).
    const points: Reading[] = [
      { x: 1, y: 2 },
      { x: 2, y: 4 },
      { x: 3, y: 5 },
      { x: 4, y: 4 },
      { x: 5, y: 5 },
    ];
    const fit = fitLine(points)!;
    expect(fit.gradient).toBeCloseTo(0.6, 10); // 6/10
    expect(fit.intercept).toBeCloseTo(2.2, 10); // 4 − 0,6 × 3
    expect(fit.r2).toBeCloseTo(0.6, 10); // 6² / (10 × 6)
  });

  it("forces the line through the origin when the relationship is proportional", () => {
    const points: Reading[] = [
      { x: 1, y: 2.1 },
      { x: 2, y: 3.9 },
      { x: 3, y: 6.2 },
    ];
    const free = fitLine(points)!;
    const forced = fitLine(points, true)!;
    expect(forced.intercept).toBe(0);
    expect(forced.throughOrigin).toBe(true);
    // Σxy/Σx² for these readings.
    expect(forced.gradient).toBeCloseTo((1 * 2.1 + 2 * 3.9 + 3 * 6.2) / (1 + 4 + 9), 10);
    expect(free.intercept).not.toBe(0);
  });

  it("takes an intercept that is zero but for rounding as zero", () => {
    const fit = fitLine(OHM)!;
    expect(fit.intercept).toBe(0);
    expect(fit.gradient).toBeCloseTo(0.88 / 0.175, 10); // Sxy / Sxx
  });

  it("keeps an intercept that is small but real, whatever the size of the readings", () => {
    const higher = OHM.map((p) => ({ x: p.x, y: p.y + 0.01 }));
    expect(fitLine(higher)!.intercept).toBeCloseTo(0.01, 10);
    // Currents of a few nanoamps: 0,1 nA is a real part of readings that size.
    const nano: Reading[] = [1, 2, 3, 4].map((x) => ({ x, y: 2e-9 * x + 1e-10 }));
    expect(fitLine(nano)!.intercept).toBeCloseTo(1e-10, 20);
  });

  it("refuses a fit it can't make", () => {
    expect(fitLine([])).toBeNull();
    expect(fitLine([{ x: 1, y: 1 }])).toBeNull();
    // Every reading at the same x: a vertical line has no gradient.
    expect(
      fitLine([
        { x: 2, y: 1 },
        { x: 2, y: 5 },
      ]),
    ).toBeNull();
    // Half-entered rows are ignored rather than poisoning the fit.
    expect(fitLine([{ x: 1, y: 2 }, { x: Number.NaN, y: 3 }])).toBeNull();
  });
});

describe("layout", () => {
  const points: Reading[] = [
    { x: 0, y: 0 },
    { x: 2, y: 4 },
    { x: 4, y: 8 },
  ];

  it("sizes the sheet in millimetres at 300 dpi", () => {
    const layout = computePlotLayout(points, plot({ widthMm: 160, heightMm: 115 }));
    expect(layout.width).toBe(1890); // 160 mm
    expect(layout.height).toBe(1358); // 115 mm
    expect(layout.plotW).toBeGreaterThan(0);
    expect(layout.plotH).toBeGreaterThan(0);
  });

  it("leaves more room once there are captions to fit", () => {
    const bare = computePlotLayout(points, plot());
    const labelled = computePlotLayout(points, plot({ title: "Force vs extension", xLabel: "Extension", yLabel: "Force" }));
    expect(labelled.top).toBeGreaterThan(bare.top);
    expect(labelled.left).toBeGreaterThan(bare.left);
    expect(labelled.plotH).toBeLessThan(bare.plotH);
  });

  it("maps readings onto the sheet with y upwards", () => {
    const layout = computePlotLayout(points, plot());
    const origin = project(layout, { x: layout.xScale.min, y: layout.yScale.min });
    const far = project(layout, { x: layout.xScale.max, y: layout.yScale.max });
    expect(origin.x).toBeCloseTo(layout.left, 6);
    expect(origin.y).toBeCloseTo(layout.top + layout.plotH, 6);
    expect(far.x).toBeCloseTo(layout.left + layout.plotW, 6);
    // Bigger y is higher up the page, i.e. a smaller pixel value.
    expect(far.y).toBeLessThan(origin.y);
  });

  it("says when there is nothing to draw", () => {
    expect(computePlotLayout([], plot()).empty).toBe(true);
    expect(computePlotLayout(points, plot()).empty).toBe(false);
  });
});

describe("the fitted line on the page", () => {
  it("spans the axes when the line stays on the sheet", () => {
    const points: Reading[] = [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ];
    const layout = computePlotLayout(points, plot());
    const segment = fitSegment(layout, layout.fit!)!;
    expect(segment[0].x).toBeCloseTo(layout.xScale.min, 6);
    expect(segment[1].x).toBeCloseTo(layout.xScale.max, 6);
  });

  it("clips the line to the axes rather than drawing off the sheet", () => {
    // A steep line: at the right-hand edge it is far above the top gridline.
    const points: Reading[] = [
      { x: 0, y: 0 },
      { x: 1, y: 100 },
    ];
    const layout = computePlotLayout(points, plot({ startAtZero: true }));
    const segment = fitSegment(layout, layout.fit!)!;
    for (const end of segment) {
      expect(end.y).toBeGreaterThanOrEqual(layout.yScale.min - 1e-9);
      expect(end.y).toBeLessThanOrEqual(layout.yScale.max + 1e-9);
    }
  });
});

describe("captions", () => {
  it("puts the unit in brackets after the quantity", () => {
    expect(axisCaption("Extension", "m")).toBe("Extension (m)");
    expect(axisCaption("Extension", "")).toBe("Extension");
    expect(axisCaption("", "m")).toBe("(m)");
    expect(axisCaption("", "")).toBe("");
  });

  it("quotes the gradient with the unit it comes out in", () => {
    const fit = fitLine([
      { x: 0, y: 0 },
      { x: 2, y: 5 },
    ])!;
    const line = describeFit(fit, plot({ xUnit: "m", yUnit: "N" }));
    expect(line).toContain("gradient = 2,5 N·m⁻¹");
    expect(line).toContain("n = 2");
  });

  it("prints a zero intercept as 0, not as rounding residue", () => {
    const line = describeFit(fitLine(OHM)!, plot({ xUnit: "A", yUnit: "V" }));
    expect(line).toContain("gradient = 5,03 V·A⁻¹");
    expect(line).toContain("intercept = 0 V");
    expect(line).not.toContain("× 10");
  });

  it("says so when the line was forced through the origin", () => {
    const fit = fitLine([{ x: 1, y: 2 }, { x: 2, y: 4.1 }], true)!;
    expect(describeFit(fit, plot())).toContain("through the origin");
  });

  it("names the file after the title", () => {
    expect(fileNameFor(plot({ title: "Force vs extension" }))).toBe("force_vs_extension.png");
    expect(fileNameFor(plot())).toBe("practical_graph.png");
  });
});

describe("the gradient's unit", () => {
  it("writes y over x with a middle dot and a negative power, the IUPAP way", () => {
    expect(gradientUnit("V", "A")).toBe("V·A⁻¹");
    expect(gradientUnit("N", "m")).toBe("N·m⁻¹");
    expect(gradientUnit("cm³", "K")).toBe("cm³·K⁻¹");
  });

  it("turns round the power an x unit already has", () => {
    expect(gradientUnit("m", "s²")).toBe("m·s⁻²"); // distance against time squared
    expect(gradientUnit("kPa", "cm⁻³")).toBe("kPa·cm³"); // pressure against 1/V
  });

  it("inverts each factor of a compound x unit", () => {
    expect(gradientUnit("N", "m·s⁻²")).toBe("N·m⁻¹·s²"); // force against acceleration
    expect(gradientUnit("J", "m²·s⁻²")).toBe("J·m⁻²·s²"); // kinetic energy against v²
  });

  it("gathers a symbol on both axes into one", () => {
    expect(gradientUnit("m·s⁻¹", "s")).toBe("m·s⁻²"); // velocity against time
    expect(gradientUnit("kg·m·s⁻¹", "m·s⁻¹")).toBe("kg"); // momentum against velocity
    expect(gradientUnit("mol·dm⁻³·s⁻¹", "mol·dm⁻³")).toBe("s⁻¹");
    // Friction against the normal force: μ has no unit.
    expect(gradientUnit("N", "N")).toBe("");
  });

  it("keeps a unit written another way whole, in brackets", () => {
    expect(gradientUnit("J", "m/s")).toBe("J·(m/s)⁻¹");
    expect(gradientUnit("m/s", "s")).toBe("(m/s)·s⁻¹");
    expect(gradientUnit("m", "s^2")).toBe("m·(s^2)⁻¹");
  });

  it("takes an axis without a unit as a pure number", () => {
    expect(gradientUnit("N", "")).toBe("N");
    expect(gradientUnit("", "m")).toBe("m⁻¹");
    expect(gradientUnit(" ", "m/s")).toBe("(m/s)⁻¹");
    expect(gradientUnit("m/s", " ")).toBe("m/s");
    expect(gradientUnit("", "")).toBe("");
  });
});

describe("one reading", () => {
  it("reads a number however it's written", () => {
    const ways: Array<[string, number]> = [
      ["0,55", 0.55],
      ["0.55", 0.55],
      [" 2,5 ", 2.5],
      [",5", 0.5],
      ["1 200", 1200],
      ["1\u00a0200", 1200], // a non-breaking space, as many spreadsheets write it
      ["1\u202f200", 1200], // a narrow one
      ["12 345,678", 12345.678],
      ["1 234 567", 1234567],
      ["-5", -5],
      ["−1 150", -1150], // a true minus sign
      ["– 5", -5], // the dash Word makes of one
      ["1,2E-3", 0.0012],
      ["1,2E−3", 0.0012],
    ];
    for (const [text, value] of ways) expect([text, parseReading(text)]).toEqual([text, value]);
  });

  it("says when it isn't a number, rather than guess", () => {
    const spaces = ["1 2", "12 34", "1 2000", "1200 500", "1 200 5", "0,5 200", "200 400 60"];
    for (const text of [...spaces, "", " ", "850x", "5 V", "1,2,3", "1.200,5", "−", "0x10", "Infinity"]) {
      expect([text, parseReading(text)]).toEqual([text, null]);
    }
  });
});

describe("pasted readings", () => {
  it("reads two columns from a spreadsheet", () => {
    expect(parseReadings("0.10\t2.5\n0.20\t4.9\n0.30\t7.6")).toEqual([
      { x: 0.1, y: 2.5 },
      { x: 0.2, y: 4.9 },
      { x: 0.3, y: 7.6 },
    ]);
  });

  it("takes spaces, semicolons or commas as the separator", () => {
    expect(parseReadings("1 2\n3 4")).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]);
    expect(parseReadings("1;2")).toEqual([{ x: 1, y: 2 }]);
    expect(parseReadings("1,2")).toEqual([{ x: 1, y: 2 }]);
  });

  it("reads a decimal comma when the comma isn't doing the splitting", () => {
    expect(parseReadings("0,10\t2,5")).toEqual([{ x: 0.1, y: 2.5 }]);
  });

  it("skips a header row and anything else that isn't a pair of numbers", () => {
    expect(parseReadings("Extension\tForce\n0.1\t2.5\n\nnonsense\n0.2\t5.0")).toEqual([
      { x: 0.1, y: 2.5 },
      { x: 0.2, y: 5 },
    ]);
  });

  it("keeps every reading with a thousands space or a true minus sign", () => {
    for (const space of [" ", "\u00a0", "\u202f"]) {
      expect(parseReadings(`0,5\t1${space}200\n1,0\t−2${space}400\n1,5\t850`)).toEqual([
        { x: 0.5, y: 1200 },
        { x: 1, y: -2400 },
        { x: 1.5, y: 850 },
      ]);
    }
  });

  it("leaves out a line that can be read in two ways", () => {
    // (1; 200) or (1 200; 5)?
    expect(parseReadings("1 200 5\n0,5 1 200\n2 400")).toEqual([{ x: 2, y: 400 }]);
  });

  it("tells pairs from a single cell or column", () => {
    for (const pairs of ["0,10\t0,55\n0,20\t0,98", "0,5 200\n1 400", "1;2", "0.5,12\n1,24"]) {
      expect([pairs, hasPairs(pairs)]).toEqual([pairs, true]);
    }
    // Read as pairs, these would start with (0; 55) and (1; 200).
    for (const single of ["0,55\r\n", "0,55\n0,98\n1,53", "1 200\n1 300", "Force\n200\n400", "Extension\tForce"]) {
      expect([single, hasPairs(single)]).toEqual([single, false]);
    }
  });
});

describe("the line at zero", () => {
  it("is drawn only when zero lies inside an axis", () => {
    expect(crossesZero({ min: -5, max: 10 })).toBe(true);
    expect(crossesZero({ min: 0, max: 10 })).toBe(false);
    expect(crossesZero({ min: -10, max: 0 })).toBe(false);
  });
});
