// Free and full access (ClassKernel Science's own, not ClassKernel's): the
// tools anyone can open, and the one password that opens the rest, apart from
// the view so they can be tested in Node.
//
// This is a courtesy gate, not security. The site is static files and its code
// is public under the MIT licence, so anyone determined can read the code, get
// round the check in their browser or run every tool from a copy of the code.
// What it does keep private is the password itself: only a slow hash of it is
// here (PBKDF2), so guessing the password from the hash takes a long time.
// To change the password, run `npm run access:hash` and paste the result into
// PASSWORD_HASH; every device then asks for the new one.

/**
 * The tools anyone can open. Every other tool is locked until the password is
 * typed, so a new tool is part of the full toolbox unless it is listed here.
 */
export const FREE_TOOLS: ReadonlySet<string> = new Set([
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

/** Where this browser remembers that it was unlocked: the password's hash, until Log out. */
export const ACCESS_KEY = "classkernel.site.access";

/** The salt the password is hashed with (the same as in scripts/access/hash-password.mjs). */
export const PASSWORD_SALT = "classkernel:";

/**
 * How many rounds of PBKDF2-SHA256 the password goes through (the same as in the
 * script): OWASP's figure, so each guess at the published hash is slow too.
 */
export const PASSWORD_ROUNDS = 600_000;

/** The password's PBKDF2-SHA256 hash, from `npm run access:hash`. Never the password itself. */
export const PASSWORD_HASH = "c5fcb75ee248900bed679ad401722f9e98774da4120821bc4ee12e54327eb26f";

/** Whether a tool needs the password before it opens. */
export function isLocked(id: string, unlocked: boolean): boolean {
  return !unlocked && !FREE_TOOLS.has(id);
}

/**
 * A group's tools with the locked ones moved to the end, each part keeping its
 * usual order, so the tools that open come first. Once unlocked, the usual order.
 */
export function freeFirst<T extends { id: string }>(tools: readonly T[], unlocked: boolean): T[] {
  if (unlocked) return [...tools];
  return [...tools.filter((t) => !isLocked(t.id, false)), ...tools.filter((t) => isLocked(t.id, false))];
}

/**
 * Thrown when this browser can't check a password. Browsers offer the hashing
 * (WebCrypto) only on a secure address: https, or localhost on this computer.
 */
export class NoPasswordCheck extends Error {
  constructor() {
    super("This browser can't check a password on this connection.");
    this.name = "NoPasswordCheck";
  }
}

/**
 * The hash of what was typed. Spaces before or after (from a paste) don't count;
 * everything else must match exactly. Takes a moment, by design.
 */
export async function passwordHash(typed: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new NoPasswordCheck();
  const utf8 = new TextEncoder();
  const key = await subtle.importKey("raw", utf8.encode(typed.trim()), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: utf8.encode(PASSWORD_SALT), iterations: PASSWORD_ROUNDS },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Whether what was typed is the password. */
export async function passwordMatches(typed: string, hash: string = PASSWORD_HASH): Promise<boolean> {
  if (!typed.trim()) return false;
  return (await passwordHash(typed)) === hash;
}

/**
 * Whether what this browser remembers still unlocks the tools: only the
 * current password's hash does, so a new password locks every device again.
 */
export function rememberedUnlock(stored: string | null, hash: string = PASSWORD_HASH): boolean {
  return stored === hash;
}
