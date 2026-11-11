import React from "react";
import ReactDOM from "react-dom/client";
const AuthBoundary=React.lazy(()=>import("./components/AuthBoundary").then(module=>({default:module.AuthBoundary})));
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import "./styles/main.css";
import "./styles/polish.css";
import "./styles/modules.css";
import "./styles/calendar.css";
import "./styles/workflow-finish.css";
import "./styles/access-control.css";
import { removeLegacyDemoData } from "./lib/demoDataCleanup";

const TechnicalClientReviewPage=React.lazy(()=>import("./components/technical/TechnicalClientReviewPage").then(module=>({default:module.TechnicalClientReviewPage})));

removeLegacyDemoData();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <React.Suspense fallback={<p role="status">Cargando…</p>}>{location.hash.startsWith("#revision-tecnica=")?<TechnicalClientReviewPage/>:<AuthBoundary />}</React.Suspense>
    </AppErrorBoundary>
  </React.StrictMode>,
);

