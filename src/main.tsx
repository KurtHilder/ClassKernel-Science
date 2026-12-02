import React from "react";
import ReactDOM from "react-dom/client";
import ToolsApp from "./tools/ToolsApp";
import { initTheme } from "./store/theme";
// Roboto, bundled rather than fetched from a font service: the three weights
// the site uses, Latin and Latin Extended only.
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-ext-400.css";
import "@fontsource/roboto/latin-500.css";
import "@fontsource/roboto/latin-ext-500.css";
import "@fontsource/roboto/latin-700.css";
import "@fontsource/roboto/latin-ext-700.css";
import "./styles.css";

// Before the first render, so a dark theme never starts with a white flash.
initTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ToolsApp />
  </React.StrictMode>,
);
