import { afterEach, describe, expect, it, vi } from "vitest";
import { webTools } from "../plugins/registry";
import {
  ACCESS_KEY,
  FREE_TOOLS,
  NoPasswordCheck,
  PASSWORD_HASH,
  PASSWORD_ROUNDS,
  PASSWORD_SALT,
  freeFirst,
  isLocked,
  passwordHash,
  passwordMatches,
  rememberedUnlock,
} from "./access";
import { PASSWORD_ROUNDS as SCRIPT_ROUNDS, PASSWORD_SALT as SCRIPT_SALT, accessHash } from "../../scripts/access/hash-password.mjs";

// The real password never appears here: the repository is public. These tests
// use a made-up one, hashed by npm run access:hash's own code (Node's PBKDF2),
// so the site's (the browser's WebCrypto) is checked against it.
const TEST_PASSWORD = "Purple-Giraffe-42";
const TEST_HASH = accessHash(TEST_PASSWORD);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("free and full access", () => {
  it("leaves these tools free, and locks the rest", () => {
    const ids = webTools().map((t) => t.id);
    expect(ids.filter((id) => FREE_TOOLS.has(id))).toEqual([
      "test-timer",
      "clock",
      "stopwatch",
      "graph-paper",
      "plot-data",
      "kinematic-graphs",
      "inclined-plane",
      "collisions",
      "ac-generator",
      "periodic-table",
      "collision-theory",
      "ph-curves",
    ]);
    expect(ids.filter((id) => !FREE_TOOLS.has(id))).toEqual([
      "noise-meter",
      "free-body-diagrams",
      "energy-profiles",
      "question-variants",
      "trampoline",
      "energy-track",
      "dc-motor",
      "faradays-law",
      "circuits",
      "photoelectric-effect",
      "fields",
      "refraction",
      "wave-machine",
      "chemical-equilibrium",
      "galvanic-cells",
      "electrolytic-cells",
      "particle-model",
      "limiting-reactants",
      "gas-laws",
      "molecular-shape",
      "tilt-meter",
      "motion-sensor",
      "magnetic-compass",
      "pitch-meter",
    ]);
    // Every free tool is a real one (a renamed tool would otherwise quietly become locked).
    for (const id of FREE_TOOLS) expect(ids, id).toContain(id);
  });

  it("locks a full-toolbox tool until the browser is unlocked; a free tool never", () => {
    expect(isLocked("circuits", false)).toBe(true);
    expect(isLocked("circuits", true)).toBe(false);
    expect(isLocked("clock", false)).toBe(false);
    expect(isLocked("clock", true)).toBe(false);
  });

  it("lists a group's locked tools after its free ones, each in the usual order, until unlocked", () => {
    const physics = ["inclined-plane", "collisions", "trampoline", "ac-generator", "faradays-law", "circuits", "photoelectric-effect"].map((id) => ({ id }));
    expect(freeFirst(physics, false).map((t) => t.id)).toEqual([
      "inclined-plane", "collisions", "ac-generator", "trampoline", "faradays-law", "circuits", "photoelectric-effect",
    ]);
    expect(freeFirst(physics, true)).toEqual(physics);
  });

  it("accepts the password exactly: capitals and symbols count, spaces around it don't", async () => {
    expect(await passwordMatches(TEST_PASSWORD, TEST_HASH)).toBe(true);
    expect(await passwordMatches(`  ${TEST_PASSWORD}\n`, TEST_HASH)).toBe(true);
    expect(await passwordMatches(TEST_PASSWORD.toLowerCase(), TEST_HASH)).toBe(false);
    expect(await passwordMatches(TEST_PASSWORD.replaceAll("-", ""), TEST_HASH)).toBe(false);
    expect(await passwordMatches("", TEST_HASH)).toBe(false);
    expect(await passwordMatches("   ", TEST_HASH)).toBe(false);
  });

  it("keeps only a slow hash of the password, made the way npm run access:hash makes it", async () => {
    expect(PASSWORD_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(SCRIPT_SALT).toBe(PASSWORD_SALT);
    expect(SCRIPT_ROUNDS).toBe(PASSWORD_ROUNDS);
    // OWASP's figure for PBKDF2-SHA256: fewer makes guessing at the published hash quicker.
    expect(PASSWORD_ROUNDS).toBeGreaterThanOrEqual(600_000);
    expect(await passwordHash(TEST_PASSWORD)).toBe(TEST_HASH);
    expect(accessHash(` ${TEST_PASSWORD} `)).toBe(TEST_HASH);
  });

  it("says so where the browser can't check a password (WebCrypto only comes with https)", async () => {
    vi.stubGlobal("crypto", undefined);
    await expect(passwordHash(TEST_PASSWORD)).rejects.toBeInstanceOf(NoPasswordCheck);
    await expect(passwordMatches(TEST_PASSWORD, TEST_HASH)).rejects.toBeInstanceOf(NoPasswordCheck);
  });

  it("remembers an unlock only while it is for the current password", () => {
    expect(ACCESS_KEY).toBe("classkernel.site.access");
    expect(rememberedUnlock(PASSWORD_HASH)).toBe(true);
    expect(rememberedUnlock(null)).toBe(false);
    expect(rememberedUnlock("yes")).toBe(false);
    expect(rememberedUnlock(TEST_HASH)).toBe(false);
  });
});
