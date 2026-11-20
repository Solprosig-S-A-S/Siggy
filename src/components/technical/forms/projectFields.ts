import type { Field, TechnicalFormKind } from "./formModel";
import { enumChoices } from "./formModel";
import type { FieldContext } from "./fieldContext";
export function projectFields(
  kind: TechnicalFormKind,
  { people }: FieldContext,
): Field[] {
  return [
    { key: "title", label: "Nombre del servicio o proyecto", required: true },
    { key: "company", label: "Empresa", required: true },
    { key: "companyNit", label: "NIT" },
    { key: "contactName", label: "Responsable de la empresa" },
    { key: "contactPosition", label: "Cargo del responsable" },
    { key: "contactPhone", label: "Teléfono del responsable" },
    { key: "contactEmail", label: "Correo del contacto", type: "email" },
    {
      key: "kind",
      label: "Tratamiento",
      type: "select",
      options: enumChoices("project", "single"),
    },
    ...(kind === "create"
      ? [
          {
            key: "origin",
            label: "Origen",
            type: "select" as const,
            options: enumChoices("quotation", "arl", "provisional"),
          },
        ]
      : []),
    { key: "arl", label: "ARL / convenio (si aplica)" },
    {
      key: "directorId",
      label: "Director del proyecto",
      type: "select",
      options: people
        .filter((person) => person.role !== "consultant" && person.active)
        .map((person) => ({ value: person.id, label: person.name })),
    },
    { key: "startDate", label: "Inicio", type: "date", required: true },
    { key: "endDate", label: "Vencimiento", type: "date", required: true },
    { key: "scope", label: "Alcance acordado", type: "textarea" },
  ];
}
