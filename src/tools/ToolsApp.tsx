import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { useAppPick } from "../store/appStore";
import { useTheme } from "../store/theme";
import { toolGroup, webToolGroups, webTools } from "../plugins/registry";
import { PluginPane } from "../components/PluginView";
import Overlays from "../components/Overlays";
import Icon from "../components/Icon";
import ToolsHome from "./ToolsHome";
import { toolFromHash, toolHash } from "./routing";
import { countEvent, countView } from "./analytics";
import { isLocked } from "./access";
import { useAccess } from "./accessStore";
import AccessDialog, { AccessStep } from "./AccessDialog";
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
// Each tool has an address of its own (…/#/galvanic-cells) to bookmark or share,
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
  // The full toolbox (access.ts): whether this browser has it, and the Log in / Request access
  // dialog, with the locked tool that was tapped, which opens once the password is in.
  const unlocked = useAccess((a) => a.unlocked);
  const [access, setAccess] = useState<{ step: AccessStep; tool?: string } | null>(null);
  const askFor = useCallback((id?: string) => {
    setAccess({ step: "login", tool: id });
    if (id) countEvent(`locked/${id}`);
  }, []);
  /** Open a tool, or ask for the password first if it is locked. */
  const openTool = useCallback(
    (id: string) => (isLocked(id, useAccess.getState().unlocked) ? askFor(id) : openPlugin(id)),
    [askFor, openPlugin],
  );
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
  // first screen, so the address is never rewritten on the way in. This and the
  // two effects below that follow and write the address are layout effects: all
  // three then happen in one go, before the page is first shown, so an address
  // changed while the site is opening is neither missed nor written over.
  useLayoutEffect(() => {
    const linked = toolFromHash(location.hash, TOOLS);
    // A renamed tool's old address (routing.ts): its new one, in place of the old.
    if (linked && location.hash !== toolHash(linked)) history.replaceState(null, "", toolHash(linked));
    if (linked && isLocked(linked, useAccess.getState().unlocked)) {
      // A link to a locked tool: the front page, asking for the password, at the front page's address.
      history.replaceState(null, "", location.pathname + location.search);
      askFor(linked);
    } else if (linked) openPlugin(linked);
    setReady(true);
  }, [openPlugin, askFor]);

  useEffect(() => setBrowserColour(theme === "dark" ? "#1b1b3f" : "#323276"), [theme]);

  // A locked tool is never shown, however it was asked for (a corner pop-up opens its tool
  // directly, and Log out can come while one is running): the effect below asks for the password.
  const lockedOpen = view === "plugin" && activePlugin !== null && isLocked(activePlugin, unlocked);
  const tool = view === "plugin" && !lockedOpen ? TOOLS.find((t) => t.id === activePlugin) : undefined;

  const goHome = useCallback(() => {
    if (tool) setReturnTo(tool.id);
    setView("home");
  }, [tool, setView]);

  useEffect(() => {
    if (!lockedOpen || !activePlugin) return;
    setView("home");
    askFor(activePlugin);
  }, [lockedOpen, activePlugin, setView, askFor]);

  // The open tool follows the address (a link on the front page, the browser's
  // Back and Forward, an address typed by hand), and the address follows the open tool.
  useLayoutEffect(() => {
    if (!ready) return;
    const follow = () => {
      const id = toolFromHash(location.hash, TOOLS);
      if (id && isLocked(id, useAccess.getState().unlocked)) {
        // Stay where you are, at its address, and ask for the password.
        history.replaceState(null, "", toolHash(tool?.id ?? null) || location.pathname + location.search);
        askFor(id);
      } else if (id) {
        if (location.hash !== toolHash(id)) history.replaceState(null, "", toolHash(id));
        openPlugin(id);
      } else goHome();
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [ready, openPlugin, goHome, askFor, tool]);

  const unlockedNow = useCallback(() => {
    const id = access?.tool;
    setAccess(null);
    if (id) openPlugin(id);
    else showToast("Every tool is unlocked on this device");
  }, [access, openPlugin, showToast]);

  const logOut = useCallback(() => {
    useAccess.getState().lock();
    showToast("Logged out: the full toolbox is locked on this device");
  }, [showToast]);

  useLayoutEffect(() => {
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
            // The app icon's prism without its navy square (scripts/icons/make-icons.mjs), so the bar's colour shows behind it.
            <img className="site-logo" src="icons/prism.svg" alt="" width={40} height={40} />
          )}
          <div className="site-titles">
            <span className="site-overline">{tool ? toolGroup(tool.group).name : HEADER_OVERLINE}</span>
            <h1 className="top-bar-title">{tool ? tool.name : HEADER_NAME}</h1>
          </div>
          {tool && EXPLAINED_TOOLS.has(tool.id) && <ExplanationsSwitch shown={explain} onChange={switchExplanations} />}
        </header>
        <main className={`main-pane ${tool ? "site-tool-pane" : "site-home-pane"}`}>
          {tool ? (
            <>
              {/* The panels in a tool have headings of the third level: this is the second, for people who move by heading. */}
              <h2 className="sr-only">Settings and results</h2>
              <PluginPane key={tool.id} plugin={tool} />
            </>
          ) : (
            <ToolsHome
              groups={GROUPS}
              returnTo={returnTo}
              onOpen={openTool}
              unlocked={unlocked}
              onLogIn={() => askFor()}
              onLogOut={logOut}
            />
          )}
        </main>
      </div>
      <Overlays />
      {access && (
        <AccessDialog
          start={access.step}
          toolName={TOOLS.find((t) => t.id === access.tool)?.name}
          onUnlocked={unlockedNow}
          onClose={() => setAccess(null)}
        />
      )}
    </div>
  );
}
