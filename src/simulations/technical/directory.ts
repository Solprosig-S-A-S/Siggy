import { readLocalRecord, readLocalRecords, writeLocalRecordIfRevision } from "../../services/localPersistence";
import type { TechnicalDirectoryPerson } from "../../../supabase/functions/_shared/technicalWorkflow.ts";
import { simulationIdentity } from "./fixtures";

const prefix = "simulation-consultants:";
const people: TechnicalDirectoryPerson[] = [
  { id: simulationIdentity.id, name: simulationIdentity.displayName, role: simulationIdentity.role, active: true },
  { id: "0f78e227-2c86-41a0-bbc5-95f70287992b", facilitatorId: "0f78e227-2c86-41a0-bbc5-95f70287992b",
    userId: "651de011-7290-4cb2-aed4-087a418077b2", name: "Consultora de prueba 1", role: "consultant", active: true, level: "Profesional", hourlyRate: 40_000 },
  { id: "c7b27e8c-a131-43f1-8ba4-7bdae667fceb", facilitatorId: "c7b27e8c-a131-43f1-8ba4-7bdae667fceb",
    userId: "0e5ca865-b54f-4b15-a8ed-ffe2ea2f98e2", name: "Consultor de prueba 2", role: "consultant", active: true, level: "Apoyo", hourlyRate: 32_000 },
];

type ConsultantChanges = Pick<TechnicalDirectoryPerson, "active" | "level" | "hourlyRate" | "paymentProfile">;
type StoredConsultant = TechnicalDirectoryPerson & { revision: number; reason: string };

export async function loadSimulationDirectory() {
  const saved = await readLocalRecords<StoredConsultant>(prefix);
  return people.map(person => saved.find(row => row.id === person.id) ?? person);
}

export async function saveSimulationConsultant(id: string, changes: ConsultantChanges, reason: string) {
  const person = people.find(row => row.id === id && row.role === "consultant");
  if (!person) throw new Error("El consultor de prueba no está disponible.");
  const { hourlyRate, level } = changes;
  if (!reason.trim() || reason.length > 10000 || (level?.length ?? 0) > 120 ||
      (hourlyRate != null && (!Number.isFinite(hourlyRate) || hourlyRate < 0))) {
    throw new Error("Revisa nivel, tarifa y motivo.");
  }
  const key = prefix + id;
  const previous = await readLocalRecord<StoredConsultant>(key);
  const revision = previous?.revision ?? 0;
  const saved: StoredConsultant = {
    ...person,
    ...previous,
    ...changes,
    hourlyRate: hourlyRate ?? previous?.hourlyRate ?? person.hourlyRate,
    paymentProfile: changes.paymentProfile ?? previous?.paymentProfile,
    revision: revision + 1,
    reason,
  };
  await writeLocalRecordIfRevision(key, saved, revision);
}
