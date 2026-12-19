import { describe, expect, it } from "vitest";
import {
  Change,
  EqSim,
  REACTIONS,
  REACTION_IDS,
  ReactionId,
  applyChange,
  canApply,
  createSim,
  equilibrium,
  kc,
  qc,
  rateConstants,
  rates,
  stepSim,
} from "./equilibrium";

/** Run until this stretch has settled (or give up after `limit` seconds). */
function settle(sim: EqSim, limit = 900) {
  const from = sim.t;
  while (sim.settledAt === null && sim.t - from < limit) stepSim(sim, 1 / 15);
  return sim;
}

const settled = (id: ReactionId) => settle(createSim(id));

const ratesNow = (sim: EqSim) => {
  const r = REACTIONS[sim.reaction];
  const s = sim.state;
  return rates(r, s.n, s.V, rateConstants(r, s.T, s.catalyst));
};

describe("K_c and temperature", () => {
  it("is the textbook value at the reference temperature", () => {
    expect(kc(REACTIONS.n2o4, 25)).toBeCloseTo(4.63e-3, 8);
    expect(kc(REACTIONS.hi, 430)).toBeCloseTo(54.3, 6);
    expect(kc(REACTIONS.haber, 500)).toBeCloseTo(0.06, 8);
  });

  it("rises with temperature for an endothermic forward reaction and falls for an exothermic one", () => {
    expect(kc(REACTIONS.n2o4, 50)).toBeGreaterThan(kc(REACTIONS.n2o4, 25));
    expect(kc(REACTIONS.cobalt, 50)).toBeGreaterThan(kc(REACTIONS.cobalt, 25));
    expect(kc(REACTIONS.hi, 480)).toBeLessThan(kc(REACTIONS.hi, 430));
    expect(kc(REACTIONS.haber, 450)).toBeGreaterThan(kc(REACTIONS.haber, 500));
  });

  it("follows van 't Hoff: the Haber K_c at 400 °C is about 0,5", () => {
    expect(kc(REACTIONS.haber, 400)).toBeGreaterThan(0.4);
    expect(kc(REACTIONS.haber, 400)).toBeLessThan(0.6);
  });

  it("k_f / k_r is K_c at every temperature, with or without a catalyst", () => {
    for (const id of REACTION_IDS) {
      const r = REACTIONS[id];
      for (const T of [r.tMin, r.tRef, r.tMax]) {
        for (const cat of [false, true]) {
          const k = rateConstants(r, T, cat);
          expect(k.kf / k.kr / kc(r, T)).toBeCloseTo(1, 9);
        }
      }
    }
  });

  it("heating speeds up both reactions, the endothermic one more", () => {
    for (const id of REACTION_IDS) {
      const r = REACTIONS[id];
      const a = rateConstants(r, r.tRef, false);
      const b = rateConstants(r, r.tRef + r.tStep, false);
      expect(b.kf).toBeGreaterThan(a.kf);
      expect(b.kr).toBeGreaterThan(a.kr);
      if (r.dH > 0) expect(b.kf / a.kf).toBeGreaterThan(b.kr / a.kr);
      else expect(b.kr / a.kr).toBeGreaterThan(b.kf / a.kf);
    }
  });
});

describe("the equilibrium amounts", () => {
  it("make Q_c = K_c", () => {
    for (const id of REACTION_IDS) {
      const r = REACTIONS[id];
      const eq = equilibrium(r, r.start.n, r.start.V, r.start.T);
      expect(qc(r, eq, r.start.V) / kc(r, r.start.T)).toBeCloseTo(1, 8);
    }
  });

  it("match a hand-worked RICE table", () => {
    // 0,20 mol N₂O₄ in 2,0 dm³: 4x² / (0,1 − x) = 4,63 × 10⁻³ → [NO₂] = 2x = 0,0204 mol·dm⁻³.
    const n2o4 = equilibrium(REACTIONS.n2o4, [0.2, 0], 2, 25);
    expect(n2o4[1] / 2).toBeCloseTo(0.0204, 4);
    // 0,20 mol each of H₂ and I₂ in 2,0 dm³: 2x / (0,1 − x) = √54,3 → [HI] = 0,157 mol·dm⁻³.
    const hi = equilibrium(REACTIONS.hi, [0.2, 0.2, 0], 2, 430);
    expect(hi[2] / 2).toBeCloseTo(0.157, 3);
    // 1 mol N₂ and 3 mol H₂ in 1 dm³ at 500 °C: about 0,61 mol NH₃.
    const haber = equilibrium(REACTIONS.haber, [1, 3, 0], 1, 500);
    expect(haber[2]).toBeCloseTo(0.613, 2);
  });

  it("are the same reached from either side", () => {
    // 0,20 mol N₂O₄ holds the same atoms as 0,40 mol NO₂.
    const r = REACTIONS.n2o4;
    const a = settle(createSim("n2o4", { n: [0.2, 0] }));
    const b = settle(createSim("n2o4", { n: [0, 0.4] }));
    const exact = equilibrium(r, [0.2, 0], 2, 25);
    for (let i = 0; i < 2; i++) {
      expect(a.state.n[i] / exact[i]).toBeCloseTo(1, 2);
      expect(b.state.n[i] / exact[i]).toBeCloseTo(1, 2);
    }
    // And for HI, from 0,40 mol HI.
    const c = settle(createSim("hi", { n: [0, 0, 0.4] }));
    const d = equilibrium(REACTIONS.hi, [0.2, 0.2, 0], 2, 430);
    expect(c.state.n[2] / d[2]).toBeCloseTo(1, 2);
  });
});

describe("a run", () => {
  it("settles within a minute from the default start, and stays put", () => {
    for (const id of REACTION_IDS) {
      const sim = settled(id);
      expect(sim.settledAt).not.toBeNull();
      expect(sim.settledAt!).toBeLessThan(60);
      // Within about 0,5 % when it counts as settled, and closer still after another 20 s.
      sim.state.n.forEach((x, i) => expect(Math.abs(x / sim.target[i] - 1)).toBeLessThan(0.02));
      stepSim(sim, 20);
      sim.state.n.forEach((x, i) => expect(Math.abs(x / sim.target[i] - 1)).toBeLessThan(0.001));
    }
  });

  it("never makes or loses atoms", () => {
    const sim = createSim("haber");
    const atoms = (n: number[]) => [2 * n[0] + n[2], 2 * n[1] + 3 * n[2]];
    const start = atoms(sim.state.n);
    for (let i = 0; i < 300; i++) stepSim(sim, 0.1);
    const end = atoms(sim.state.n);
    expect(end[0]).toBeCloseTo(start[0], 9);
    expect(end[1]).toBeCloseTo(start[1], 9);
  });

  it("starts with the forward rate fastest and ends with the rates equal", () => {
    const sim = createSim("n2o4");
    const first = sim.samples[0];
    expect(first.rf).toBeGreaterThan(0);
    expect(first.rr).toBe(0);
    settle(sim);
    const last = sim.samples[sim.samples.length - 1];
    expect(last.rr / last.rf).toBeCloseTo(1, 1);
  });

  it("samples every tenth of a second, and thins the samples on a long run", () => {
    const sim = createSim("hi");
    stepSim(sim, 1);
    expect(sim.samples.length).toBe(11);
    expect(sim.samples[5].t).toBeCloseTo(0.5, 6);
    stepSim(sim, 10);
    applyChange(sim, { kind: "heat" });
    stepSim(sim, 500);
    expect(sim.samples.length).toBeLessThanOrEqual(2400);
    expect(sim.every).toBeGreaterThan(0.1);
    // The change's two samples survive the thinning.
    const edges = sim.samples.filter((p) => p.edge);
    expect(edges.length).toBe(2);
    expect(edges[0].t).toBe(edges[1].t);
  });
});

describe("changes", () => {
  const after = (id: ReactionId, change: Change) => {
    const sim = settled(id);
    // From the exact equilibrium, so "no shift" is exactly none.
    sim.state.n = [...sim.target];
    const r0 = ratesNow(sim);
    const k0 = kc(REACTIONS[id], sim.state.T);
    const mark = applyChange(sim, change);
    expect(mark).not.toBeNull();
    const r1 = ratesNow(sim);
    return { sim, mark: mark!, r0, r1, k0, k1: kc(REACTIONS[id], sim.state.T) };
  };
  /** How the reaction then moves: + forward, − reverse, 0 not at all. */
  const moves = (sim: EqSim) => {
    const r = REACTIONS[sim.reaction];
    const p = r.species.findIndex((s) => s.nu > 0);
    const d = sim.target[p] - sim.state.n[p];
    return Math.abs(d) < 1e-9 * Math.max(1, sim.state.n[p]) ? 0 : Math.sign(d);
  };

  it("shift each reaction the way Le Chatelier says", () => {
    expect(moves(after("hi", { kind: "compress" }).sim)).toBe(0);
    expect(moves(after("haber", { kind: "compress" }).sim)).toBe(1);
    expect(moves(after("n2o4", { kind: "compress" }).sim)).toBe(-1);
    expect(moves(after("n2o4", { kind: "heat" }).sim)).toBe(1);
    expect(moves(after("haber", { kind: "heat" }).sim)).toBe(-1);
    expect(moves(after("haber", { kind: "remove", species: 2 }).sim)).toBe(1);
    expect(moves(after("n2o4", { kind: "add", species: 1 }).sim)).toBe(-1);
    expect(moves(after("cobalt", { kind: "water" }).sim)).toBe(-1);
    expect(moves(after("cobalt", { kind: "hcl" }).sim)).toBe(1);
    expect(moves(after("cobalt", { kind: "agno3" }).sim)).toBe(-1);
    expect(moves(after("cobalt", { kind: "heat" }).sim)).toBe(1);
    expect(moves(after("n2o4", { kind: "catalyst", on: true }).sim)).toBe(0);
  });

  it("change K_c only with temperature", () => {
    for (const change of [{ kind: "add", species: 0 }, { kind: "compress" }, { kind: "catalyst", on: true }] as Change[]) {
      const { k0, k1 } = after("haber", change);
      expect(k1).toBe(k0);
    }
    const { k0, k1 } = after("haber", { kind: "cool" });
    expect(k1).toBeGreaterThan(k0);
  });

  it("make the rates jump the way the graphs show", () => {
    // More of a reactant: only the forward rate jumps.
    let x = after("haber", { kind: "add", species: 0 });
    expect(x.r1.rf).toBeGreaterThan(x.r0.rf);
    expect(x.r1.rr).toBeCloseTo(x.r0.rr, 12);
    // More of a product: only the reverse rate.
    x = after("n2o4", { kind: "add", species: 1 });
    expect(x.r1.rr).toBeGreaterThan(x.r0.rr);
    expect(x.r1.rf).toBeCloseTo(x.r0.rf, 12);
    // Compressing: both, the side with more moles of gas more.
    x = after("haber", { kind: "compress" });
    expect(x.r1.rf / x.r0.rf).toBeCloseTo(16, 6);
    expect(x.r1.rr / x.r0.rr).toBeCloseTo(4, 6);
    // A catalyst: both by the same factor.
    x = after("hi", { kind: "catalyst", on: true });
    expect(x.r1.rf / x.r0.rf).toBeCloseTo(x.r1.rr / x.r0.rr, 9);
    expect(x.r1.rf / x.r0.rf).toBeGreaterThan(1);
    // Cooling: both drop, the endothermic (here the reverse) more.
    x = after("hi", { kind: "cool" });
    expect(x.r1.rf).toBeLessThan(x.r0.rf);
    expect(x.r1.rr / x.r0.rr).toBeLessThan(x.r1.rf / x.r0.rf);
  });

  it("are marked: a sample either side at the same moment, and a label", () => {
    const { sim, mark } = after("n2o4", { kind: "compress" });
    expect(mark.label).toBe("Volume halved");
    const [a, b] = sim.samples.slice(-2);
    expect(a.t).toBe(b.t);
    expect(b.c[1] / a.c[1]).toBeCloseTo(2, 9);
    expect(sim.stretch.t).toBe(mark.t);
    expect(sim.settledAt).toBeNull();
    expect(after("n2o4", { kind: "heat" }).mark.label).toBe("Heated to 50 °C");
    expect(after("cobalt", { kind: "agno3" }).mark.label).toBe("AgNO₃ added");
  });

  it("a catalyst at equilibrium leaves it at equilibrium", () => {
    const { sim } = after("haber", { kind: "catalyst", on: true });
    expect(sim.settledAt).toBe(sim.t);
  });

  it("are offered only where they make sense", () => {
    const sim = createSim("n2o4");
    expect(canApply(sim, { kind: "compress" })).toBe(true);
    applyChange(sim, { kind: "compress" });
    // Half the starting volume is as far as the syringe goes.
    expect(canApply(sim, { kind: "compress" })).toBe(false);
    expect(canApply(sim, { kind: "expand" })).toBe(true);
    // Nothing to remove yet.
    expect(canApply(sim, { kind: "remove", species: 1 })).toBe(false);
    expect(canApply(sim, { kind: "hcl" })).toBe(false);
    const co = createSim("cobalt");
    expect(canApply(co, { kind: "compress" })).toBe(false);
    expect(canApply(co, { kind: "catalyst", on: true })).toBe(false);
    expect(canApply(co, { kind: "add", species: 0 })).toBe(false);
    // The beaker holds 250 cm³: three lots of 50 cm³ of water on 100 cm³, then no more.
    for (let i = 0; i < 3; i++) expect(applyChange(co, { kind: "water" })).not.toBeNull();
    expect(canApply(co, { kind: "water" })).toBe(false);
    const hot = createSim("n2o4", { T: 100 });
    expect(canApply(hot, { kind: "heat" })).toBe(false);
    expect(applyChange(hot, { kind: "heat" })).toBeNull();
  });
});
