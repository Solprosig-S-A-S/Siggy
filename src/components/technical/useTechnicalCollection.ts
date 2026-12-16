import { useCallback, useEffect, useRef, useState } from "react";
import type {
  TechnicalListQuery,
  TechnicalPage,
} from "../../services/technicalWorkflowService";
export function useTechnicalCollection<T>(
  load: (
    local: boolean,
    query: TechnicalListQuery,
  ) => Promise<TechnicalPage<T>>,
  id: (row: T) => string,
  local: boolean,
  filters: TechnicalListQuery,
  guard: () => void,
) {
  const [rows, setRows] = useState<T[]>([]),
    [nextCursor, setCursor] = useState<TechnicalPage<T>["nextCursor"]>(null),
    [warning, setWarning] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [loadingMore, setLoadingMore] = useState(false);
  const serial = useRef(0),
    alive = useRef(true),
    moreFlight = useRef(false),
    key = JSON.stringify(filters),
    latest = useRef(filters);
  latest.current = filters;
  const refresh = useCallback(async () => {
    const request = ++serial.current;
    setLoading(true);
    setError("");
    moreFlight.current = false;
    setLoadingMore(false);
    try {
      const result = await load(local, { ...latest.current, cursor: null });
      guard();
      if (alive.current && serial.current === request) {
        setRows(result.records);
        setCursor(result.nextCursor);
        setWarning(result.warning);
      }
    } catch (error) {
      if (alive.current && serial.current === request)
        setError(
          error instanceof Error ? error.message : "No se pudo consultar.",
        );
    } finally {
      if (alive.current && serial.current === request) setLoading(false);
    }
  }, [local, load, guard]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      ++serial.current;
    };
  }, []);
  useEffect(() => {
    ++serial.current;
    setLoading(true);
    setCursor(null);
    setRows([]);
    setError("");
    setWarning("");
    const timer = setTimeout(() => void refresh(), 250);
    return () => {
      clearTimeout(timer);
      ++serial.current;
    };
  }, [refresh, key]);
  const loadMore = async () => {
    if (!nextCursor || loading || moreFlight.current) return;
    moreFlight.current = true;
    setLoadingMore(true);
    setError("");
    const request = serial.current;
    try {
      const result = await load(local, {
        ...latest.current,
        cursor: nextCursor,
      });
      guard();
      if (alive.current && request === serial.current) {
        setRows((previous) => {
          const merged = new Map(previous.map((row) => [id(row), row]));
          // A direct link, edit or save can already have supplied a fresher copy.
          for (const row of result.records) if (!merged.has(id(row))) merged.set(id(row), row);
          return [...merged.values()];
        });
        setCursor(result.nextCursor);
        setWarning(result.warning);
      }
    } catch (error) {
      if (alive.current && request === serial.current)
        setError(
          error instanceof Error
            ? error.message
            : "No se pudo cargar la página. Puedes reintentar.",
        );
    } finally {
      if (alive.current && request === serial.current) {
        moreFlight.current = false;
        setLoadingMore(false);
      }
    }
  };
  return {
    rows,
    setRows,
    nextCursor,
    warning,
    error,
    setError,
    loading,
    loadingMore,
    refresh,
    loadMore,
  };
}
