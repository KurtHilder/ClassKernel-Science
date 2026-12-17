import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "../store/theme";
import { ThemeChoice } from "../lib/theme";
import { PluginManifest, ToolGroup } from "../plugins/registry";
import Icon from "../components/Icon";
import Segmented from "../components/Segmented";
import { findTools } from "./find";
import { isAppleMobile, promptInstall, useInstall } from "./pwa";

/** The source code, on GitHub. */
export const REPO_URL = "https://github.com/KurtHilder/ClassKernel-Science";
/** Where problems are reported and ideas suggested: the repository's issues, opening on its two templates. */
export const ISSUES_URL = `${REPO_URL}/issues/new/choose`;
/** The MIT licence the code is shared under. */
export const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;
import { toolHash } from "./routing";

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
}: {
  groups: GroupWithTools[];
  /** The tool just closed: its row is brought into view and focused, so Back returns to where you were. */
  returnTo: string | null;
  onOpen: (id: string) => void;
}) {
  const themeChoice = useTheme((t) => t.choice);
  const setThemeChoice = useTheme((t) => t.setChoice);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => findTools(groups, query), [groups, query]);
  const found = shown.flatMap((g) => g.tools);
  const searchRef = useRef<HTMLInputElement>(null);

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
      </div>

      <InstallOffer />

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
                {g.tools.map((t) => (
                  <li key={t.id}>
                    <a className="site-tool" href={toolHash(t.id)} data-tool={t.id}>
                      <span className="site-tool-icon" aria-hidden>
                        <Icon name={t.icon} size={22} />
                      </span>
                      <span className="site-tool-text">
                        <span className="site-tool-name">{t.name}</span>
                        <span className="site-tool-tagline">{t.tagline}</span>
                      </span>
                      <Icon name="chevron_right" size={20} className="site-tool-go" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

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
          </span>
          <a className="site-foot-link" href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
            <Icon name="chat_bubble" size={18} /> Report a problem or suggest an idea (on GitHub)
          </a>
        </div>
        <Segmented options={THEME_OPTIONS} value={themeChoice} onChange={setThemeChoice} label="Colours" small />
      </footer>
    </div>
  );
}

/**
 * "Install the app": a button where the browser can install it (Android, and
 * Chrome or Edge on a computer), the steps on an iPhone or iPad, and nothing
 * once it is installed or where neither applies.
 */
function InstallOffer() {
  const { canPrompt, installed } = useInstall();
  if (installed) return null;
  const apple = isAppleMobile(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  if (!canPrompt && !apple) return null;
  return (
    <div className="site-install" role="note">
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
        <button className="tonal" onClick={() => void promptInstall()}>
          Install
        </button>
      )}
    </div>
  );
}
