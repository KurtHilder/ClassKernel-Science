import { useCallback, useEffect, useState } from "react";
import { useAppPick } from "../store/appStore";
import { useTheme } from "../store/theme";
import { toolGroup, webToolGroups, webTools } from "../plugins/registry";
import { PluginPane } from "../components/PluginView";
import Overlays from "../components/Overlays";
import Icon from "../components/Icon";
import ToolsHome from "./ToolsHome";
import { toolFromHash, toolHash } from "./routing";
import { countView } from "./analytics";
import { EXPLAINED_TOOLS, ExplanationsSwitch, useExplanations } from "./explanations";
import "./tools-site.css";
// After the site's own styles: what changes on a phone and in the installed app,
// and how the simulations fit each screen.
import "./phone.css";
import "./simulations.css";

// ClassKernel Science: the teaching tools in any browser, with nothing to
// install and nothing uploaded (`npm run build`; see docs/development.md), in
// navy and gold (store/theme.ts sets the colours).
//
// Each tool has an address of its own (…/#/galvanic-cell) to bookmark or share,
// and the front page lists them as links to those addresses.

/** The site's name, in the browser tab and when it is installed as an app. */
export const SITE_NAME = "ClassKernel Science";
/** The header on the front page: "science tools" over "ClassKernel" (a tool shows its group over its name instead). */
export const HEADER_OVERLINE = "science tools";
export const HEADER_NAME = "ClassKernel";

const TOOLS = webTools();
const GROUPS = webToolGroups();

/** The browser's own colour around the page (a phone's address bar), to match the header. */
function setBrowserColour(colour: string) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = colour;
}

export default function ToolsApp() {
  const { view, activePlugin, openPlugin, setView, showToast } = useAppPick("view", "activePlugin", "openPlugin", "setView", "showToast");
  const theme = useTheme((t) => t.theme);
  const [ready, setReady] = useState(false);
  // The tool last closed, so the front page can put you back beside it.
  const [returnTo, setReturnTo] = useState<string | null>(null);
  // The notes under the simulations' settings, shown or hidden (the switch in the header). On a
  // phone they are under the picture, out of sight, so a message says what the switch did.
  const [explain, setExplain] = useExplanations();
  const switchExplanations = useCallback(
    (on: boolean) => {
      setExplain(on);
      showToast(on ? "Explanations shown under the settings" : "Explanations hidden");
    },
    [setExplain, showToast],
  );

  // Open the tool the address names (a bookmark, a shared link) before the
  // first screen, so the address is never rewritten on the way in.
  useEffect(() => {
    const linked = toolFromHash(location.hash, TOOLS);
    if (linked) openPlugin(linked);
    setReady(true);
  }, [openPlugin]);

  useEffect(() => setBrowserColour(theme === "dark" ? "#1b1b3f" : "#323276"), [theme]);

  const tool = view === "plugin" ? TOOLS.find((t) => t.id === activePlugin) : undefined;

  const goHome = useCallback(() => {
    if (tool) setReturnTo(tool.id);
    setView("home");
  }, [tool, setView]);

  // The open tool follows the address (a link on the front page, the browser's
  // Back and Forward, an address typed by hand), and the address follows the open tool.
  useEffect(() => {
    if (!ready) return;
    const follow = () => {
      const id = toolFromHash(location.hash, TOOLS);
      if (id) openPlugin(id);
      else goHome();
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [ready, openPlugin, goHome]);

  useEffect(() => {
    if (!ready) return;
    const want = toolHash(tool?.id ?? null);
    if (location.hash !== want) history.pushState(null, "", want || location.pathname + location.search);
    document.title = tool ? `${tool.name} — ${SITE_NAME}` : SITE_NAME;
    // A view of this tool (or the front page) for the visit counts, on the live site only.
    countView(tool?.id ?? null);
  }, [ready, tool]);

  if (!ready) return <div className="boot-screen">Loading…</div>;

  return (
    <div className={`app-shell tools-site ${explain ? "" : "no-explain"}`}>
      <div className="app-body">
        <header className="top-bar site-bar no-print">
          {tool ? (
            <button className="icon-btn site-back" onClick={goHome} aria-label="Back to all tools" title="Back to all tools">
              <Icon name="arrow_back" />
            </button>
          ) : (
            <span className="site-logo" aria-hidden>
              <Icon name="science" size={24} />
            </span>
          )}
          <div className="site-titles">
            <span className="site-overline">{tool ? toolGroup(tool.group).name : HEADER_OVERLINE}</span>
            <h1 className="top-bar-title">{tool ? tool.name : HEADER_NAME}</h1>
          </div>
          {tool && EXPLAINED_TOOLS.has(tool.id) && <ExplanationsSwitch shown={explain} onChange={switchExplanations} />}
        </header>
        <main className={`main-pane ${tool ? "site-tool-pane" : "site-home-pane"}`}>
          {tool ? <PluginPane key={tool.id} plugin={tool} /> : <ToolsHome groups={GROUPS} returnTo={returnTo} onOpen={openPlugin} />}
        </main>
      </div>
      <Overlays />
    </div>
  );
}
