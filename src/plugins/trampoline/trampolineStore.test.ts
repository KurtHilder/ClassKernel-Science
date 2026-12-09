import { beforeEach, describe, expect, it } from "vitest";
import { useTrampoline } from "./trampolineStore";

const st = () => useTrampoline.getState();

describe("the trampoline's run", () => {
  beforeEach(() => {
    st().setParams({ release: "button" });
    st().reset();
  });

  it("a chosen moment pauses the run there; the slider reaches as far as the run has got", () => {
    st().setRunning(true);
    st().setT(3.2);
    st().goTo(1.5);
    expect(st()).toMatchObject({ t: 1.5, running: false, reached: 3.2 });
    st().goTo(4);
    expect(st().reached).toBe(4);
    st().goTo(-1);
    expect(st().t).toBe(0);
  });

  it("Let go, then back to before it and Let go again: letting go moves to the earlier moment", () => {
    st().setT(2);
    st().letGo();
    expect(st().pressedAt).toBe(2);
    // Later in the same run: already let go.
    st().goTo(2.5);
    st().letGo();
    expect(st().pressedAt).toBe(2);
    // Back before 2 s: let go there instead.
    st().goTo(1.4);
    st().letGo();
    expect(st().pressedAt).toBe(1.4);
  });

  it("a change to the set-up starts again from the beginning", () => {
    st().setT(2);
    st().letGo();
    st().setParams({ childMass: 35 });
    expect(st()).toMatchObject({ t: 0, running: false, pressedAt: null, reached: 0 });
  });
});
