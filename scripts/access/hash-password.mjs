// The hash of a new access password, for PASSWORD_HASH in src/tools/access.ts.
//
//   npm run access:hash        then type the password and press Enter
//
// The password is read from the keyboard (standard input), not the command
// line, so it stays out of the shell's history. Only the hash goes into the
// code: the repository is public. Changing it asks every device for the new
// password, as the hash each one remembers no longer matches.

import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

/** What comes before the password when it is hashed (the same as PASSWORD_SALT in src/tools/access.ts). */
export const PASSWORD_SALT = "classkernel:";

export function accessHash(password) {
  return createHash("sha256").update(PASSWORD_SALT + password, "utf8").digest("hex");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY });
  rl.question("New access password: ", (password) => {
    rl.close();
    if (!password) {
      console.error("No password typed; nothing to do.");
      process.exit(1);
    }
    console.log(accessHash(password));
  });
}
