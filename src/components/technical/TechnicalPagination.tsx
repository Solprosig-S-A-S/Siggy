import React from "react";
export function TechnicalPagination({
  count,
  hasMore,
  busy,
  onMore,
}: {
  count: number;
  hasMore: boolean;
  busy: boolean;
  onMore: () => void;
}) {
  return (
    <div className="technical-pagination">
      <span>
        {count} {count===1?"registro":"registros"}{hasMore ? " · Hay más resultados" : ""}
      </span>
      {hasMore && (
        <button type="button" disabled={busy} onClick={onMore}>
          {busy ? "Cargando…" : "Cargar más resultados"}
        </button>
      )}
    </div>
  );
}
