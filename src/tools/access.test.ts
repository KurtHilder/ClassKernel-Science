import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { webTools } from "../plugins/registry";
import { ACCESS_KEY, FREE_TOOLS, PASSWORD_HASH, PASSWORD_SALT, isLocked, passwordHash, passwordMatches, rememberedUnlock } from "./access";
import { PASSWORD_SALT as SCRIPT_SALT, accessHash } from "../../scripts/access/hash-password.mjs";

// The real password never appears here: the repository is public. These tests
// use a made-up one, hashed the same way.
const TEST_PASSWORD = "[t]=Test*Password^1";
const TEST_HASH = createHash("sha256").update(PASSWORD_SALT + TEST_PASSWORD).digest("hex");

describe("free and full access", () => {
  it("leaves these tools free, and locks the rest", () => {
    const ids = webTools().map((t) => t.id);
    expect(ids.filter((id) => FREE_TOOLS.has(id))).toEqual([
      "test-timer",
      "clock",
      "stopwatch",
      "graph-paper",
      "practical-graph",
      "motion-graph",
      "slope-simulator",
      "collisions",
      "generator",
      "chemistry-reference",
      "reaction-rates",
      "titration",
    ]);
    expect(ids.filter((id) => !FREE_TOOLS.has(id))).toEqual([
      "noise-meter",
      "trampoline",
      "induction",
      "circuit-builder",
      "photoelectric",
      "galvanic-cell",
      "electrolytic-cell",
    ]);
    // Every free tool is a real one (a renamed tool would otherwise quietly become locked).
    for (const id of FREE_TOOLS) expect(ids, id).toContain(id);
  });

  it("locks a full-toolbox tool until the browser is unlocked; a free tool never", () => {
    expect(isLocked("circuit-builder", false)).toBe(true);
    expect(isLocked("circuit-builder", true)).toBe(false);
    expect(isLocked("clock", false)).toBe(false);
    expect(isLocked("clock", true)).toBe(false);
  });

  it("accepts the password exactly: capitals and symbols count, spaces around it don't", () => {
    expect(passwordMatches(TEST_PASSWORD, TEST_HASH)).toBe(true);
    expect(passwordMatches(`  ${TEST_PASSWORD}\n`, TEST_HASH)).toBe(true);
    expect(passwordMatches(TEST_PASSWORD.toLowerCase(), TEST_HASH)).toBe(false);
    expect(passwordMatches(TEST_PASSWORD.replace(/[[\]]/g, ""), TEST_HASH)).toBe(false);
    expect(passwordMatches("", TEST_HASH)).toBe(false);
  });

  it("keeps only a hash of the password, made the way npm run access:hash makes it", () => {
    expect(PASSWORD_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(SCRIPT_SALT).toBe(PASSWORD_SALT);
    expect(accessHash(TEST_PASSWORD)).toBe(TEST_HASH);
    expect(passwordHash(TEST_PASSWORD)).toBe(TEST_HASH);
  });

  it("remembers an unlock only while it is for the current password", () => {
    expect(ACCESS_KEY).toBe("classkernel.site.access");
    expect(rememberedUnlock(PASSWORD_HASH)).toBe(true);
    expect(rememberedUnlock(null)).toBe(false);
    expect(rememberedUnlock("yes")).toBe(false);
    expect(rememberedUnlock(TEST_HASH)).toBe(false);
  });
});
