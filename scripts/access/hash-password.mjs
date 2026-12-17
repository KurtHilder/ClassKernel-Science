// The hash of a new access password, for PASSWORD_HASH in src/tools/access.ts.
//
//   npm run access:hash        then type the password and press Enter
//
// The password is read from the keyboard (standard input), not the command
// line, so it stays out of the shell's history. Only the hash goes into the
// code: the repository is public. Changing it asks every device for the new
// password, as the hash each one remembers no longer matches.

import { pbkdf2Sync } from "node:crypto";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

/** The salt and rounds the password is hashed with (the same as PASSWORD_SALT and PASSWORD_ROUNDS in src/tools/access.ts). */
export const PASSWORD_SALT = "classkernel:";
export const PASSWORD_ROUNDS = 600_000;

/** PBKDF2-SHA256 of the password, as the site hashes what is typed (spaces before or after don't count). */
export function accessHash(password) {
  return pbkdf2Sync(password.trim(), PASSWORD_SALT, PASSWORD_ROUNDS, 32, "sha256").toString("hex");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY });
  rl.question("New access password: ", (password) => {
    rl.close();
    if (!password.trim()) {
      console.error("No password typed; nothing to do.");
      process.exit(1);
    }
    console.log(accessHash(password));
  });
}
