import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
// oxlint-disable-next-line import/no-unassigned-import -- Panda CSS entry (layers are generated)
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element.");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
