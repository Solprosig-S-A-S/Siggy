import React, { useLayoutEffect, useState } from "react";

interface Props {
  id: string;
  title: string;
  metadata: React.ReactNode;
  status: React.ReactNode;
  action?: React.ReactNode;
  reviewAction?: React.ReactNode;
  note?: { label: string; text: string };
  reveal: boolean;
  renderDetail: (expanded: boolean) => React.ReactNode;
}

export function TechnicalReviewRecordCard({ id, title, metadata, status, action, reviewAction, note, reveal, renderDetail }: Props) {
  const [view, setView] = useState<"summary" | "detail" | null>(null);
  const expanded = reveal || view === "detail";
  const detailId = `${id}-detail`;

  useLayoutEffect(() => {
    if (reveal) setView("detail");
  }, [reveal]);

  return (
    <article id={id} tabIndex={-1} className="technical-surface technical-review-record" data-expanded={expanded}>
      <header className="technical-review-record-header">
        <div className="technical-review-record-title">
          <small>{metadata}</small>
          <h3>{title}</h3>
          {status}
        </div>
        <div className="technical-actions technical-review-record-actions">
          <button type="button" className="technical-review-detail-toggle" aria-expanded={expanded} aria-controls={detailId} onClick={() => setView(expanded ? "summary" : "detail")}>
            {expanded ? "Ocultar detalle" : reviewAction ? "Abrir para revisar" : "Ver detalle"}
          </button>
          {action}
          {expanded && reviewAction}
        </div>
      </header>
      {note && (
        <p className="technical-review-note technical-review-record-note">
          <strong>{note.label}</strong>
          <span>{note.text}</span>
        </p>
      )}
      <div id={detailId} className="technical-review-record-detail" hidden={!expanded}>
        {/* Keep typed review notes on collapse, once a user has opened the record. */}
        {(expanded || view !== null) && renderDetail(expanded)}
      </div>
    </article>
  );
}
