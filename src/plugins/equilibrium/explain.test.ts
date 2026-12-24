import { describe, expect, it } from "vitest";
import { Change, EqSim, REACTIONS, REACTION_IDS, ReactionId, applyChange, canApply, createSim, kc, qc, stepSim } from "./equilibrium";
import { describeChange, shiftAfter, verdict } from "./explain";

function settled(id: ReactionId): EqSim {
  const sim = createSim(id);
  while (sim.settledAt === null && sim.t < 900) stepSim(sim, 1 / 15);
  // From the exact equilibrium, as a textbook question starts.
  sim.state.n = [...sim.target];
  return sim;
}

const ALL_CHANGES = (id: ReactionId): Change[] => {
  const out: Change[] = [];
  REACTIONS[id].species.forEach((_, i) => out.push({ kind: "add", species: i }, { kind: "remove", species: i }));
  out.push({ kind: "heat" }, { kind: "cool" }, { kind: "compress" }, { kind: "expand" }, { kind: "catalyst", on: true });
  out.push({ kind: "hcl" }, { kind: "water" }, { kind: "agno3" });
  return out;
};

describe("which reaction a change favours", () => {
  it("agrees with Q_c against K_c straight after every change, for every reaction", () => {
    for (const id of REACTION_IDS) {
      const r = REACTIONS[id];
      for (const change of ALL_CHANGES(id)) {
        const sim = settled(id);
        if (!canApply(sim, change)) continue;
        const mark = applyChange(sim, change)!;
        const q = qc(r, mark.after.n, mark.after.V);
        const k = kc(r, mark.after.T);
        // Measured from the exact equilibrium before the change, so Q_c was K_c.
        const expected = Math.abs(q / k - 1) < 1e-9 ? "none" : q < k ? "forward" : "reverse";
        expect(`${id} ${mark.label}: ${shiftAfter(r, change)}`).toBe(`${id} ${mark.label}: ${expected}`);
      }
    }
  });

  it("gives the answers a memo expects", () => {
    expect(shiftAfter(REACTIONS.hi, { kind: "compress" })).toBe("none");
    expect(shiftAfter(REACTIONS.haber, { kind: "compress" })).toBe("forward");
    expect(shiftAfter(REACTIONS.haber, { kind: "cool" })).toBe("forward");
    expect(shiftAfter(REACTIONS.haber, { kind: "remove", species: 2 })).toBe("forward");
    expect(shiftAfter(REACTIONS.n2o4, { kind: "heat" })).toBe("forward");
    expect(shiftAfter(REACTIONS.n2o4, { kind: "add", species: 1 })).toBe("reverse");
    expect(shiftAfter(REACTIONS.n2o4, { kind: "expand" })).toBe("forward");
    expect(shiftAfter(REACTIONS.cobalt, { kind: "water" })).toBe("reverse");
    expect(shiftAfter(REACTIONS.cobalt, { kind: "hcl" })).toBe("forward");
    expect(shiftAfter(REACTIONS.cobalt, { kind: "cool" })).toBe("reverse");
    expect(shiftAfter(REACTIONS.n2o4, { kind: "catalyst", on: true })).toBe("none");
  });
});

describe("the explanation of a change", () => {
  const explain = (id: ReactionId, change: Change) => {
    const sim = settled(id);
    const mark = applyChange(sim, change)!;
    return describeChange(REACTIONS[id], change, mark.before, mark.after);
  };

  it("names the favoured reaction and why", () => {
    expect(explain("haber", { kind: "compress" }).principle).toContain("fewer moles of gas");
    expect(explain("haber", { kind: "compress" }).principle).toContain("the forward reaction is favoured (4 mol of gas → 2 mol)");
    expect(explain("n2o4", { kind: "compress" }).principle).toContain("the reverse reaction is favoured (2 mol of gas → 1 mol)");
    expect(explain("hi", { kind: "compress" }).principle).toContain("neither reaction is favoured");
    expect(explain("n2o4", { kind: "heat" }).principle).toContain("favouring the endothermic reaction");
    expect(explain("n2o4", { kind: "heat" }).principle).toContain("the forward reaction is favoured");
    expect(explain("haber", { kind: "heat" }).principle).toContain("the reverse reaction is favoured");
    expect(explain("cobalt", { kind: "agno3" }).principle).toContain("the reverse reaction is favoured");
  });

  it("says K_c changes only with temperature, and which way", () => {
    expect(explain("n2o4", { kind: "heat" }).kc).toMatch(/^K_c changes with temperature: it increases from 4,63 × 10⁻³ to 0,0277/);
    expect(explain("haber", { kind: "heat" }).kc).toContain("decreases");
    const add = explain("n2o4", { kind: "add", species: 1 }).kc;
    expect(add).toContain("K_c doesn't change");
    expect(add).toContain("more than K_c");
    expect(explain("haber", { kind: "remove", species: 2 }).kc).toContain("less than K_c");
  });

  it("describes the concentration–time graph", () => {
    const add = explain("n2o4", { kind: "add", species: 1 }).concentrations;
    expect(add).toContain("At once [NO₂] jumps up");
    expect(add).toContain("Then [NO₂] falls and [N₂O₄] rises gradually");
    expect(add).toContain("[NO₂] doesn't go all the way back: it ends higher than before");
    expect(explain("n2o4", { kind: "compress" }).concentrations).toContain("Every concentration doubles at once");
    expect(explain("hi", { kind: "compress" }).concentrations).toContain("Then they stay constant: there is no shift.");
    expect(explain("haber", { kind: "heat" }).concentrations).toContain("No concentration jumps");
    expect(explain("haber", { kind: "catalyst", on: true }).concentrations).toContain("the lines stay flat");
  });

  it("describes the rate–time graph", () => {
    expect(explain("haber", { kind: "add", species: 1 }).rates).toContain("The forward rate jumps up at once");
    expect(explain("haber", { kind: "add", species: 1 }).rates).toContain("the reverse rate doesn't jump");
    expect(explain("haber", { kind: "remove", species: 2 }).rates).toContain("The reverse rate drops at once");
    expect(explain("haber", { kind: "remove", species: 2 }).rates).toContain("at a rate lower than before");
    expect(explain("haber", { kind: "compress" }).rates).toContain("Both rates jump up at once, the forward rate more.");
    expect(explain("hi", { kind: "catalyst", on: true }).rates).toContain("Both rates jump up at once by the same factor");
    expect(explain("n2o4", { kind: "heat" }).rates).toContain("Both rates jump up at once, the forward rate more.");
    expect(explain("haber", { kind: "heat" }).rates).toContain("Both rates jump up at once, the reverse rate more.");
    expect(explain("haber", { kind: "heat" }).rates).toContain("at a rate higher than before");
  });

  it("says what can be seen", () => {
    expect(explain("n2o4", { kind: "compress" }).colour).toBe(
      "NO₂ is brown and N₂O₄ colourless: the gas turns darker at once, then gradually lighter: it ends darker than at the start.",
    );
    expect(explain("n2o4", { kind: "heat" }).colour).toContain("gradually darker");
    expect(explain("cobalt", { kind: "hcl" }).colour).toContain("turns bluer");
    expect(explain("cobalt", { kind: "water" }).colour).toContain("turns pinker");
    expect(explain("haber", { kind: "heat" }).colour).toBeUndefined();
  });
});

describe("a change made before equilibrium", () => {
  const PRINCIPLE = "The system wasn't at equilibrium yet, so Le Chatelier's principle doesn't say what happens: compare Q_c with K_c.";
  /** `part` seconds into the run (0: at the start). */
  const early = (id: ReactionId, change: Change, part = 0, start?: Parameters<typeof createSim>[1]) => {
    const sim = createSim(id, start);
    if (part) stepSim(sim, part);
    const mark = applyChange(sim, change)!;
    return describeChange(REACTIONS[id], change, mark.before, mark.after);
  };

  it("takes the faster reaction from Q_c and K_c: halving N₂O₄ at t = 0", () => {
    const e = early("n2o4", { kind: "compress" });
    expect(e.shift).toBe("forward");
    expect(e.principle).toBe(PRINCIPLE);
    expect(e.kc).toBe("K_c doesn't change: only a change of temperature changes K_c. Straight after the change Q_c = 0, less than K_c = 4,63 × 10⁻³, so the forward reaction runs faster until Q_c = K_c.");
    expect(e.concentrations).toContain("Then [N₂O₄] falls and [NO₂] rises gradually, until the lines level off at equilibrium.");
    expect(e.rates).toContain("Then the forward rate decreases and the reverse rate increases until they are equal, at equilibrium.");
    expect(e.colour).toBe("NO₂ is brown and N₂O₄ colourless: the gas turns gradually darker.");
    expect(early("n2o4", { kind: "compress" }, 1.5).colour).toBe("NO₂ is brown and N₂O₄ colourless: the gas turns darker at once, then gradually darker still.");
  });

  it("says nothing that is true only from equilibrium, for every change of every reaction", () => {
    for (const id of REACTION_IDS)
      for (const part of [0, 1])
        for (const change of ALL_CHANGES(id)) {
          const sim = createSim(id);
          if (part) stepSim(sim, part);
          if (!canApply(sim, change)) continue;
          const mark = applyChange(sim, change)!;
          expect(sim.changes.length).toBe(1);
          const e = describeChange(REACTIONS[id], change, mark.before, mark.after);
          const all = [e.principle, e.kc, e.concentrations, e.rates, e.colour ?? ""].join(" ");
          const where = `${id} t=${part} ${mark.label}: ${all}`;
          expect(e.principle, where).toBe(PRINCIPLE);
          expect(all, where).not.toMatch(/ends (higher|lower|darker|lighter|the same)|stay flat|equal again|new (dynamic )?equilibrium|is favoured|than before|Q_c = K_c again|NaN|Infinity|undefined|—/);
          if (change.kind === "catalyst") expect(e.kc, where).toBe("K_c and Q_c don't change: equilibrium is reached sooner.");
        }
  });

  it("heating: K_c's change, then Q_c, with no reaction said to be favoured", () => {
    expect(early("n2o4", { kind: "heat" }).kc).toBe(
      "K_c changes with temperature: it increases from 4,63 × 10⁻³ to 0,0277. Straight after the change Q_c = 0, less than K_c = 0,0277, so the forward reaction runs faster until Q_c = K_c.",
    );
    // No NO₂ yet: the reverse rate is zero, so the heating is not put down to more particles.
    expect(early("n2o4", { kind: "heat" }).rates).toBe("The forward rate jumps up at once; the reverse rate doesn't jump. A higher temperature makes the forward reaction faster: there is nothing for the reverse reaction yet. Then the forward rate decreases and the reverse rate increases until they are equal, at equilibrium.");
  });

  it("reads well with nothing of a reactant, or nothing that can react", () => {
    expect(early("hi", { kind: "add", species: 2 }, 0, { n: [0, 0, 0] }).kc).toContain("there is no H₂ or I₂, so Q_c");
    expect(early("n2o4", { kind: "add", species: 1 }, 0, { n: [0, 0] }).kc).toContain("there is no N₂O₄, so Q_c can't be worked out: only the reverse reaction can run, until Q_c = K_c.");
    const none = early("hi", { kind: "add", species: 0 }, 0, { n: [0, 0, 0] });
    expect(none.kc).toContain("Nothing can react yet, so Q_c has no value.");
    expect(none.shift).toBe("none");
    expect(none.concentrations).toContain("Then they stay constant.");
  });

  it("leaves the sentences at equilibrium as they were", () => {
    const sim = settled("n2o4");
    const mark = applyChange(sim, { kind: "compress" })!;
    const e = describeChange(REACTIONS.n2o4, { kind: "compress" }, mark.before, mark.after);
    expect(e.principle).toContain("the reverse reaction is favoured");
    expect(e.kc).toContain("until Q_c = K_c again.");
    expect(e.rates).toContain("until they are equal again: a new dynamic equilibrium");
  });
});

describe("the readout", () => {
  it("compares Q_c with K_c", () => {
    expect(verdict(0.001, 0.0046, false)).toBe("Q_c < K_c: the forward reaction is faster until Q_c = K_c.");
    expect(verdict(0.01, 0.0046, false)).toContain("the reverse reaction is faster");
    expect(verdict(0.0046, 0.0046, true)).toContain("at equilibrium");
    expect(verdict(NaN, 1, false)).toContain("Nothing can react");
  });
});
