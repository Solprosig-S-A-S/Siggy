import type {
  TechnicalDirectoryPerson,
  TechnicalWorkspace,
} from "../../../services/technicalWorkflowService";
export interface FieldContext {
  data: TechnicalWorkspace | null;
  people: TechnicalDirectoryPerson[];
  activities: Array<{ value: string; label: string }>;
  assignments: Array<{ value: string; label: string }>;
}
