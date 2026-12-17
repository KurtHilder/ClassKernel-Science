// Free and full access (ClassKernel Science's own, not ClassKernel's): the
// tools anyone can open, and the one password that opens the rest, apart from
// the view so they can be tested in Node.
//
// This is a courtesy gate, not security. The site is static files and its code
// is public under the MIT licence, so anyone determined can read the code, get
// round the check in their browser or run every tool from a copy of the code.
// What it does keep private is the password itself: only its hash is here.
// To change the password, run `npm run access:hash` and paste the result into
// PASSWORD_HASH; every device then asks for the new one.

import { sha256Hex } from "../lib/sha256";

/**
 * The tools anyone can open. Every other tool is locked until the password is
 * typed, so a new tool is part of the full toolbox unless it is listed here.
 */
export const FREE_TOOLS: ReadonlySet<string> = new Set([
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

/** Where this browser remembers that it was unlocked: the password's hash, until Log out. */
export const ACCESS_KEY = "classkernel.site.access";

/** What comes before the password when it is hashed (the same as in scripts/access/hash-password.mjs). */
export const PASSWORD_SALT = "classkernel:";

/** SHA-256 of PASSWORD_SALT + the password, from `npm run access:hash`. Never the password itself. */
export const PASSWORD_HASH = "2f44980d518c1f22fd9019252f227b52bd76040685bd2e6b489007b7f4375933";

/** Whether a tool needs the password before it opens. */
export function isLocked(id: string, unlocked: boolean): boolean {
  return !unlocked && !FREE_TOOLS.has(id);
}

/** The hash of what was typed. Spaces before or after (from a paste) don't count; everything else must match exactly. */
export function passwordHash(typed: string): string {
  return sha256Hex(PASSWORD_SALT + typed.trim());
}

/** Whether what was typed is the password. */
export function passwordMatches(typed: string, hash: string = PASSWORD_HASH): boolean {
  return passwordHash(typed) === hash;
}

/**
 * Whether what this browser remembers still unlocks the tools: only the
 * current password's hash does, so a new password locks every device again.
 */
export function rememberedUnlock(stored: string | null, hash: string = PASSWORD_HASH): boolean {
  return stored === hash;
}
