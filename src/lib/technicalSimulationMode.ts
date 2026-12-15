declare const __SIGGY_TECHNICAL_SIMULATION__: boolean;

export const technicalSimulation = typeof __SIGGY_TECHNICAL_SIMULATION__ === "boolean" && __SIGGY_TECHNICAL_SIMULATION__;

// Only the separate simulator entry point imports and installs the local implementation.
type PracticeServices = typeof import("../simulations/technical/services");
let practice: PracticeServices | undefined;
export function installPracticeServices(services: PracticeServices) {
  if (technicalSimulation) practice = services;
}
export function practiceServices() {
  if (!technicalSimulation || !practice) throw new Error("Abre el simulador de Línea Técnica.");
  return practice;
}
