// Which version of the site this is: the pull request it was published from,
// for the front page's footer. ClassKernel Science's own.
//
// vite.config.ts writes it into index.html as the site is built, not into the
// code, so that a file of code that hasn't changed keeps its name and isn't
// downloaded again.

import { REPO_URL } from "./contact";

/** The <meta> of index.html that holds it: "#32 2026-12-22". */
export const VERSION_META = "site-version";

/** What to write for the commit the site is built from: its pull request (or its own id), and its day. */
export function versionMark(commit: string, day: string, subject: string): string {
  // "Merge pull request #32 from …", or "… (#32)" for one squashed into a single commit.
  const [, merged, squashed] = /^Merge pull request #(\d+) |\(#(\d+)\)$/.exec(subject) ?? [];
  const pr = merged ?? squashed;
  return `${pr ? `#${pr}` : commit.slice(0, 7)} ${day}`;
}

/** What to show for it: a name, its page on GitHub and the day. Null when there is none, as in `npm run dev`. */
export function readVersion(mark: string | undefined): { name: string; url: string; day: string } | null {
  const [, pr, commit, day] = /^(?:#(\d+)|([0-9a-f]{7})) (\d{4}-\d\d-\d\d)$/.exec(mark ?? "") ?? [];
  if (!day) return null;
  return {
    name: pr ? `PR #${pr}` : commit,
    url: pr ? `${REPO_URL}/pull/${pr}` : `${REPO_URL}/commit/${commit}`,
    day: new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  };
}
