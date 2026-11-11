export type TechnicalCollection = "projects" | "observations" | "entries";
export interface TechnicalCursor {
  at: string;
  id: string;
  local?: boolean;
}
export interface TechnicalListQuery {
  search?: string;
  status?: string;
  kind?: string;
  id?: string | null;
  cursor?: TechnicalCursor | null;
  pageSize?: number;
}
export interface TechnicalPage<T> {
  records: T[];
  nextCursor: TechnicalCursor | null;
  warning: string;
  source: "cloud" | "local" | "cache";
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function technicalListQuery(
  collection: TechnicalCollection,
  input: TechnicalListQuery = {},
) {
  const search = input.search?.trim() || "",
    status = input.status || "",
    kind = input.kind || "";
  if (typeof search !== "string" || search.length > 160)
    throw new Error("La búsqueda admite hasta 160 caracteres.");
  const states =
    collection === "projects"
      ? ["planning", "active", "closed"]
      : collection === "observations"
        ? ["open", "in_progress", "closed"]
        : [];
  const kinds =
    collection === "projects"
      ? ["project", "single"]
      : collection === "observations"
        ? ["commitment", "risk", "observation"]
        : [];
  if ((status && !states.includes(status)) || (kind && !kinds.includes(kind)))
    throw new Error("Filtro técnico inválido.");
  const pageSize = input.pageSize ?? 25;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50)
    throw new Error("Solicita entre 1 y 50 registros por página.");
  if (input.id && !uuid.test(input.id))
    throw new Error("Identificador de búsqueda inválido.");
  const cursor = input.cursor || null;
  if (
    cursor &&
    (!uuid.test(cursor.id) || !Number.isFinite(Date.parse(cursor.at)))
  )
    throw new Error("La página solicitada no es válida. Actualiza la lista.");
  return { search, status, kind, id: input.id || null, pageSize, cursor };
}
export function technicalMatches(
  collection: TechnicalCollection,
  value: any,
  input: TechnicalListQuery,
) {
  const q = technicalListQuery(collection, input),
    data = collection === "projects" ? value.data : value;
  const id = collection === "projects" ? data.core.id : value.id;
  if (q.id && q.id !== id) return false;
  const status = collection === "projects" ? data.state : value.issue?.status;
  const kind = collection === "projects" ? data.core.kind : value.issue?.type;
  if ((q.status && status !== q.status) || (q.kind && kind !== q.kind))
    return false;
  const words =
    collection === "projects"
      ? [
          data.core.title,
          data.core.company,
          data.core.quoteReference,
          data.core.arl,
          ...data.orders.map((item: { reference: string }) => item.reference),
        ]
      : collection === "observations"
        ? [
            value.company,
            value.issue.title,
            value.issue.owner,
            value.issue.description,
          ]
        : [value.codigo_consecutivo, value.empresa_nombre, value.tematica];
  return words
    .join(" ")
    .toLocaleLowerCase("es")
    .includes(q.search.toLocaleLowerCase("es"));
}
export function technicalLocalPage<T>(
  collection: TechnicalCollection,
  values: T[],
  input: TechnicalListQuery,
  date: (row: T) => string,
  id: (row: T) => string,
): Pick<TechnicalPage<T>, "records" | "nextCursor"> {
  const q = technicalListQuery(collection, input);
  const sorted = values
    .filter((row) => technicalMatches(collection, row, q))
    .sort(
      (a, b) =>
        Date.parse(date(b)) - Date.parse(date(a)) || id(b).localeCompare(id(a)),
    );
  const after = sorted.filter(
    (row) =>
      !q.cursor ||
      Date.parse(date(row)) < Date.parse(q.cursor.at) ||
      (Date.parse(date(row)) === Date.parse(q.cursor.at) &&
        id(row) < q.cursor.id),
  );
  const records = after.slice(0, q.pageSize),
    last = records.at(-1);
  return {
    records,
    nextCursor:
      after.length > q.pageSize && last
        ? { at: date(last), id: id(last), local: true }
        : null,
  };
}
