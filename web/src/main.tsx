import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { registerServiceWorker } from "./pwa/register";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/site.css";
import "./styles/wb-ui.css";
import "./styles/wb-side.css";
import "./styles/wb-graph.css";
import "./styles/wb-inspect.css";
import "./styles/wb-shell.css";
import "./styles/ux.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
