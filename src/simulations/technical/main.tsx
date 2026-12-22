import React from "react";
import { createRoot } from "react-dom/client";
import { technicalSimulation } from "../../lib/technicalSimulationMode";
import { AppErrorBoundary } from "../../components/AppErrorBoundary";
import "../../styles/main.css";
import "../../styles/polish.css";
import "../../styles/modules.css";
import "../../styles/workflow-finish.css";
import "../../styles/access-control.css";
import "../../styles/controls.css";
import "./simulation.css";

import { startHistoryCleanup } from "../../services/moduleHistory";
startHistoryCleanup();
const root = createRoot(document.getElementById("root")!);

if (technicalSimulation) {
  const { TechnicalSimulation, initializeSimulation } = await import("./TechnicalSimulation");
  initializeSimulation();
  root.render(<AppErrorBoundary><TechnicalSimulation /></AppErrorBoundary>);
} else {
  root.render(<main className="technical-simulation"><p>Abre este simulador con <code>npm run tecnica:simular</code>.</p></main>);
}
