import React from "react";
import ReactDOM from "react-dom/client";
import ToolsApp from "./tools/ToolsApp";
import RootBoundary from "./components/RootBoundary";
import { initTheme } from "./store/theme";
import { startPwa } from "./tools/pwa";
import { startPhoneHelpers } from "./tools/phone";
import { startAnalytics } from "./tools/analytics";
// Rounded corners in the pictures, for a browser without them (an older iPad).
import "./lib/roundRect";
// Roboto, bundled rather than fetched from a font service: the three weights
// the site uses, Latin and Latin Extended only.
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-ext-400.css";
import "@fontsource/roboto/latin-500.css";
import "@fontsource/roboto/latin-ext-500.css";
import "@fontsource/roboto/latin-700.css";
import "@fontsource/roboto/latin-ext-700.css";
// Roboto Mono, for the header's two lines.
import "@fontsource/roboto-mono/latin-500.css";
import "@fontsource/roboto-mono/latin-ext-500.css";
import "./styles.css";

// Before the first render, so a dark theme never starts with a white flash.
initTheme();
// Installing as an app and the offline copy (src/tools/pwa.ts).
startPwa();
startPhoneHelpers();
// Visit counts, on the live site only (src/tools/analytics.ts).
startAnalytics();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RootBoundary>
      <ToolsApp />
    </RootBoundary>
  </React.StrictMode>,
);
