import { KeyboardEvent, RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "../store/theme";
import { ThemeChoice } from "../lib/theme";
import { PluginManifest, ToolGroup } from "../plugins/registry";
import Icon from "../components/Icon";
import Segmented from "../components/Segmented";
import { modalOpen } from "../components/Modal";
import { findTools } from "./find";
import { hideInstallOffer, isAppleMobile, promptInstall, showInstallOffer, useInstall } from "./pwa";
import { ISSUES_URL, LICENSE_URL, REPO_URL } from "./contact";
import { freeFirst, isLocked } from "./access";
import PrivacyNotice from "./PrivacyNotice";
import { toolHash } from "./routing";
import { VERSION_META, readVersion } from "./version";

// The front page: the tools under their four headings, side
// by side on a wide screen so every tool is in view at once, with a search for
// the ones whose name doesn't say what they're about ("pH", "Nernst").

const THEME_OPTIONS: Array<{ value: ThemeChoice; label: string }> = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match this device" },
];

export type GroupWithTools = ToolGroup & { tools: PluginManifest[] };

export default function ToolsHome({
  groups,
  returnTo,
  onOpen,
  unlocked,
  onLogIn,
  onLogOut,
}: {
  groups: GroupWithTools[];
  /** The tool just closed: its row is brought into view and focused, so Back returns to where you were. */
  returnTo: string | null;
  /** Open a tool (a locked one asks for the password first). */
  onOpen: (id: string) => void;
  /** Whether this browser has the full toolbox (src/tools/access.ts). */
  unlocked: boolean;
  /** Log in: the password, with Request access a step away. */
  onLogIn: () => void;
  /** Log out: the full toolbox locked again on this browser. */
  onLogOut: () => void;
}) {
  const themeChoice = useTheme((t) => t.choice);
  const setThemeChoice = useTheme((t) => t.setChoice);
  const [query, setQuery] = useState("");
  // The locked tools go to the end of their group, in search results too, until this browser is unlocked.
  const ordered = useMemo(() => groups.map((g) => ({ ...g, tools: freeFirst(g.tools, unlocked) })), [groups, unlocked]);
  const shown = useMemo(() => findTools(ordered, query), [ordered, query]);
  const found = shown.flatMap((g) => g.tools);
  const searchRef = useRef<HTMLInputElement>(null);
  const [privacy, setPrivacy] = useState(false);
  const version = useMemo(() => readVersion(document.querySelector<HTMLMetaElement>(`meta[name="${VERSION_META}"]`)?.content), []);

  // Installing: the bar after the tools, until it is closed; then a link in the footer.
  const { canPrompt, installed, hidden } = useInstall();
  const installable = !installed && (canPrompt || isAppleMobile(navigator.userAgent, navigator.maxTouchPoints ?? 0));
  const installBar = useRef<HTMLDivElement>(null);
  const installLink = useRef<HTMLButtonElement>(null);
  const closeInstall = () => {
    hideInstallOffer();
    // The × has gone: the focus goes to the footer's link that brings the bar back, which
    // appears just below where the bar was (a toast would cover it on a phone).
    requestAnimationFrame(() => installLink.current?.focus());
  };
  const reopenInstall = () => {
    showInstallOffer();
    requestAnimationFrame(() => {
      installBar.current?.scrollIntoView({ block: "nearest" });
      installBar.current?.focus({ preventScroll: true });
    });
  };

  useEffect(() => {
    if (!returnTo) return;
    const row = document.querySelector<HTMLElement>(`.site-tool[data-tool="${returnTo}"]`);
    row?.scrollIntoView({ block: "nearest" });
    row?.focus({ preventScroll: true });
    // Only on arrival: a later search shouldn't pull the focus back.
  }, []);

  // "/" jumps to the search from anywhere on the page, as on many websites.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (modalOpen()) return; // a dialog (Log in, Privacy) keeps its keys
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && found.length === 1) onOpen(found[0].id);
    if (e.key === "Escape" && query) {
      e.preventDefault();
      setQuery("");
    }
  };

  return (
    <div className="site-home">
      <div className="site-intro">
        <p>
          Teaching tools to open in any browser, with nothing to install. Pick one below, or search by topic. Nothing
          you make is uploaded or saved online; pictures you save are downloaded to this device.
        </p>
        <div className="site-find">
          <div className="site-search" role="search">
            <Icon name="search" size={20} className="site-search-icon" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Find a tool: pH, momentum, Nernst…"
              aria-label="Find a tool"
              aria-describedby="site-search-count"
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button className="icon-btn site-search-clear" onClick={() => setQuery("")} aria-label="Clear the search" title="Clear the search">
                <Icon name="close" size={20} />
              </button>
            )}
            <span id="site-search-count" className="sr-only" aria-live="polite">
              {query ? `${found.length} ${found.length === 1 ? "tool" : "tools"} found` : ""}
            </span>
          </div>
          {unlocked ? (
            <div className="site-access">
              <span className="site-access-mark" title="Every tool is unlocked on this device">
                <Icon name="lock_open" size={18} /> Full access
              </span>
              <button type="button" className="site-login" onClick={onLogOut} title="Lock the full toolbox on this device again">
                Log out
              </button>
            </div>
          ) : (
            <button type="button" className="site-login" onClick={onLogIn} title="Unlock the full toolbox with the access password">
              <Icon name="lock" size={18} /> Log in
            </button>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="site-empty">
          <Icon name="search" size={32} />
          <p>
            No tool matches “{query.trim()}”. Try another word, or <button className="text" onClick={() => setQuery("")}>show all the tools</button>.
          </p>
        </div>
      ) : (
        <div className="site-groups">
          {shown.map((g) => (
            <section key={g.id} className={`site-group site-group-${g.id}`} aria-labelledby={`site-group-${g.id}`}>
              <div className="site-group-head">
                <span className="site-group-icon" aria-hidden>
                  <Icon name={g.icon} size={24} />
                </span>
                <div>
                  <h2 id={`site-group-${g.id}`}>{g.name}</h2>
                  <p>{g.blurb}</p>
                </div>
              </div>
              <ul className="site-tools">
                {g.tools.map((t) => {
                  const inner = (
                    <>
                      <span className="site-tool-icon" aria-hidden>
                        <Icon name={t.icon} size={22} />
                      </span>
                      <span className="site-tool-text">
                        <span className="site-tool-name">{t.name}</span>
                        <span className="site-tool-tagline">{t.tagline}</span>
                      </span>
                    </>
                  );
                  return (
                    <li key={t.id}>
                      {isLocked(t.id, unlocked) ? (
                        // Shown, but whitewashed, with a lock on its icon: a tap asks for the password.
                        <button type="button" className="site-tool is-locked" data-tool={t.id} onClick={() => onOpen(t.id)}>
                          {inner}
                          <span className="sr-only"> (locked: part of the full toolbox)</span>
                          <Icon name="lock" size={18} className="site-tool-lock" />
                        </button>
                      ) : (
                        <a className="site-tool" href={toolHash(t.id)} data-tool={t.id}>
                          {inner}
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {installable && !hidden && <InstallOffer canPrompt={canPrompt} barRef={installBar} onClose={closeInstall} />}

      <footer className="site-foot">
        <div className="site-foot-text">
          <span className="muted">ClassKernel Science: Physical Sciences teaching tools, built from the ClassKernel classroom app.</span>
          <span className="muted">Visits, and which tools are opened, are counted anonymously, without cookies.</span>
          <span className="muted">
            Open source under the{" "}
            <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
              MIT licence
            </a>
            {" · "}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
              Source code on GitHub
            </a>
            {version && (
              <>
                {" · Version: "}
                <a href={version.url} target="_blank" rel="noopener noreferrer">
                  {version.name}
                </a>
                , {version.day}
              </>
            )}
          </span>
          <a className="site-foot-link" href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="chat_bubble" size={18} /> Report a problem or suggest an idea (on GitHub)
          </a>
          <button type="button" className="site-foot-link site-foot-privacy" onClick={() => setPrivacy(true)}>
            <Icon name="info" size={18} /> Privacy
          </button>
          {installable && hidden && (
            <button ref={installLink} type="button" className="site-foot-link site-foot-install" onClick={reopenInstall}>
              <Icon name="download" size={18} /> Install the app
            </button>
          )}
        </div>
        <Segmented options={THEME_OPTIONS} value={themeChoice} onChange={setThemeChoice} label="Colours" small />
      </footer>
      {privacy && <PrivacyNotice onClose={() => setPrivacy(false)} />}
    </div>
  );
}

/**
 * "Install the app", after the tools: a button where the browser can install it
 * (Android, and Chrome or Edge on a computer), or the steps on an iPhone or iPad.
 * The front page shows it only where installing is possible and it hasn't been
 * closed; its × hides it for good on this browser.
 */
function InstallOffer({
  canPrompt,
  barRef,
  onClose,
}: {
  canPrompt: boolean;
  barRef: RefObject<HTMLDivElement>;
  onClose: () => void;
}) {
  return (
    <div className="site-install" role="note" aria-label="Install ClassKernel Science" ref={barRef} tabIndex={-1}>
      <span className="site-install-icon" aria-hidden>
        <Icon name="download" size={22} />
      </span>
      <p>
        <b>Install ClassKernel Science</b> on this device: it opens from the home screen, full-screen, and works with no
        signal.
        {!canPrompt && (
          <>
            {" "}
            Tap <b>Share</b> (the square with an arrow) in the browser, then <b>Add to Home Screen</b>.
          </>
        )}
      </p>
      {canPrompt && (
        <button className="tonal site-install-go" onClick={() => void promptInstall()}>
          Install
        </button>
      )}
      <button
        type="button"
        className="icon-btn site-install-close"
        onClick={onClose}
        aria-label="Close (don't show this again)"
        title="Don't show this again"
      >
        <Icon name="close" size={20} />
      </button>
    </div>
  );
}
