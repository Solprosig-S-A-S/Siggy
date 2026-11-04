import React from "react";
import ReactDOM from "react-dom/client";
import { AuthBoundary } from "./components/AuthBoundary";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import "./styles/main.css";
import "./styles/polish.css";
import "./styles/modules.css";
import "./styles/calendar.css";
import "./styles/workflow-finish.css";
import "./styles/access-control.css";
import { removeLegacyDemoData } from "./lib/demoDataCleanup";

removeLegacyDemoData();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <AuthBoundary />
    </AppErrorBoundary>
  </React.StrictMode>,
);

