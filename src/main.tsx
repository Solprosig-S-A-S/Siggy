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
import "./styles/site.css";
import "./styles/controls.css";
import { removeLegacyDemoData } from "./lib/demoDataCleanup";
import { startHistoryCleanup } from "./services/moduleHistory";

const TechnicalClientReviewPage=React.lazy(()=>import("./components/technical/TechnicalClientReviewPage").then(module=>({default:module.TechnicalClientReviewPage})));

const QuoteAcceptancePage = React.lazy(() => import("./components/QuoteAcceptancePage").then(module => ({ default: module.QuoteAcceptancePage })));
const SatisfactionPage = React.lazy(() => import("./components/SatisfactionPage").then(module => ({ default: module.SatisfactionPage })));
const hash = location.hash;
const Route = hash.startsWith("#encuesta-satisfaccion=") ? SatisfactionPage :
  hash.startsWith("#aceptar-cotizacion=") ? QuoteAcceptancePage :
  hash.startsWith("#revision-tecnica=") ? TechnicalClientReviewPage : AuthBoundary;

removeLegacyDemoData();
startHistoryCleanup();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <React.Suspense fallback={<p role="status">Cargando…</p>}><Route /></React.Suspense>
    </AppErrorBoundary>
  </React.StrictMode>,
);

