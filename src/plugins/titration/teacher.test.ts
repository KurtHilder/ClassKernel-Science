import { describe, expect, it } from "vitest";
import { Setup, pHAfter, soluteById } from "./chemistry";
import { indicatorText, titrationLine } from "./teacher";

const setup = (flask: string, burette: string, cFlask = 0.1, cBurette = 0.1, vFlask = 25): Setup => ({
  flask: { solute: soluteById(flask), concentration: cFlask, volume: vFlask },
  burette: { solute: soluteById(burette), concentration: cBurette },
});
const line = (s: Setup, added: number, indicator: string | null = null, reveal = true) => titrationLine(s, added, pHAfter(s, added), indicator, reveal);

describe("the line in teacher mode", () => {
  const hcl = setup("hcl", "naoh");

  it("follows a strong acid with a strong base: in excess, nearly there, at equivalence (pH 7), past it", () => {
    expect(line(hcl, 0)).toBe("Only HCl in the flask so far: pH 1,00.");
    expect(line(hcl, 10)).toBe("HCl is in excess: all the NaOH added so far has reacted, so the pH changes slowly.");
    expect(line(hcl, 24.5)).toMatch(/^Nearly at the equivalence point/);
    expect(line(hcl, 25)).toBe(
      "The equivalence point: n(HCl) and n(NaOH) are exactly in the ratio of the balanced equation. The salt formed does not hydrolyse, so the pH is 7.",
    );
    expect(line(hcl, 30)).toMatch(/^Past the equivalence point: NaOH is now in excess/);
  });

  it("says why the pH at equivalence is above 7 for a weak acid, and below 7 for a weak base", () => {
    expect(line(setup("ch3cooh", "naoh"), 25)).toMatch(/conjugate base of CH₃COOH reacts with water to form OH⁻, so the pH is above 7\.$/);
    expect(line(setup("nh3", "hcl"), 25)).toMatch(/conjugate acid of NH₃ reacts with water to form H₃O⁺, so the pH is below 7\.$/);
  });

  it("names each equivalence point of a diprotic acid", () => {
    const oxalic = setup("oxalic", "naoh");
    expect(line(oxalic, 25)).toBe("The first equivalence point: each H₂C₂O₄ has given up 1 H⁺.");
    expect(line(oxalic, 35)).toBe("Past the first equivalence point: the next H⁺ of each H₂C₂O₄ is reacting now.");
    expect(line(oxalic, 50)).toMatch(/^The equivalence point: n\(H₂C₂O₄\)/);
  });

  it("adds what the indicator shows, and with the concentration hidden says only that", () => {
    expect(line(hcl, 10, "phenolphthalein")).toMatch(/so the pH changes slowly\. Phenolphthalein is colourless\.$/);
    expect(line(hcl, 30, "phenolphthalein", false)).toBe("Phenolphthalein is pink.");
    expect(line(hcl, 30, null, false)).toBe("Add an indicator to see the end point.");
    expect(indicatorText("phenolphthalein", 9)).toBe("Phenolphthalein is changing colour: pH 9,0 is in its range.");
    expect(indicatorText("universal", 9)).toBeNull();
  });

  it("has no equivalence point for two acids", () => {
    expect(line(setup("hcl", "ch3cooh"), 10)).toBe("HCl and CH₃COOH are not an acid and a base, so there is no equivalence point.");
  });
});
