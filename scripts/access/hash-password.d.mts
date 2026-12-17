// Types for hash-password.mjs, so the unit tests (src/tools/access.test.ts) can check it hashes as the site does.
export const PASSWORD_SALT: string;
export const PASSWORD_ROUNDS: number;
export function accessHash(password: string): string;
