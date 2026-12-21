import { protectEditor } from "../../../services/moduleHistory";
import { useEffect, useMemo, useRef, useState } from "react";
import { captureAccountGuard } from "../../../lib/accountStorage";
import {
  listTechnicalFormDrafts,
  saveTechnicalFormDraft,
  deleteTechnicalFormDraft,
} from "../../../services/technicalFormDraftService";
import type { TechnicalFormDraft } from "../../../services/technicalFormDraftService";
export function useTechnicalFormDraft(
  key: string,
  value: Omit<TechnicalFormDraft, "savedAt" | "schemaVersion">,
  restore: (draft: TechnicalFormDraft) => void,
) {
  const guard = useMemo(() => captureAccountGuard(), [key]),
    initial = useRef(
      JSON.stringify({
        item: value.item,
        repeatUntil: value.repeatUntil,
        weekdays: value.weekdays,
      }),
    );
  const [choices, setChoices] = useState<
      Array<{ key: string; value: TechnicalFormDraft }>
    >([]),
    [candidate, setCandidate] = useState<TechnicalFormDraft | null>(null),
    [candidateKey, setCandidateKey] = useState(""),
    [discarding, setDiscarding] = useState(false),
    [ready, setReady] = useState(false),
    [message, setMessage] = useState("Recuperando borrador del formulario…");
  const draftId = useRef(crypto.randomUUID()),
    restoredKey = useRef("");
  const writeKey = key + ":draft:" + draftId.current;
  const latest = useRef(value),
    alive = useRef(true),
    submitting = useRef(false),
    ownDraft = useRef(false),
    discardingRef = useRef(false),
    saved = useRef(false),
    blocked = useRef(true);
  latest.current = value;
  const dirty = () =>
    JSON.stringify({
      item: latest.current.item,
      repeatUntil: latest.current.repeatUntil,
      weekdays: latest.current.weekdays,
    }) !== initial.current;
  const persist = async () => {
    if (blocked.current || submitting.current || saved.current)
      return;
    try {
      if (!dirty()) {
        // Undoing the last edit clears only this form's autosave. Earlier
        // versions remain available in the separate daily history.
        if (!ownDraft.current) return;
        ownDraft.current = false;
        try { await deleteTechnicalFormDraft(writeKey, guard); }
        catch (cause) { ownDraft.current = true; throw cause; }
        if (alive.current && !dirty())
          setMessage("Los cambios sin guardar se conservarán en este navegador.");
        return;
      }
      ownDraft.current = true;
      await saveTechnicalFormDraft(
        writeKey,
        {
          schemaVersion: 1,
          draftId: draftId.current,
          savedAt: new Date().toISOString(),
          ...latest.current,
        },
        guard,
      );
      if (alive.current && dirty())
        setMessage("Borrador del formulario conservado en este navegador.");
    } catch (error) {
      if (alive.current)
        setMessage(
          error instanceof Error
            ? error.message
            : "No se pudo conservar el borrador del formulario.",
        );
    }
  };
  useEffect(() => {
    alive.current = true;
    void listTechnicalFormDrafts(key, guard)
      .then((rows) => {
        if (!alive.current) return;
        setChoices(rows);
        setCandidate(rows[0]?.value || null);
        setCandidateKey(rows[0]?.key || "");
        blocked.current = rows.length > 0;
        setReady(true);
        setMessage(
          rows.length
            ? "Hay borradores anteriores disponibles para recuperar."
            : "Los cambios sin guardar se conservarán en este navegador.",
        );
      })
      .catch((error) => {
        if (alive.current) {
          setReady(true);
          setMessage(
            error instanceof Error
              ? error.message
              : "No se pudo consultar el borrador.",
          );
        }
      });
    return () => {
      alive.current = false;
      void persist();
    };
  }, [key, guard]);
  const serialized = JSON.stringify(value);
  useEffect(() => {
    if (!ready || candidate) return;
    const timer = setTimeout(() => void persist(), 350);
    const flush = () => void persist();
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [serialized, ready, candidate]);
  return {
    candidate,
    discarding,
    choices,
    candidateKey,
    choose: (key: string) => {
      if (discardingRef.current) return;
      const choice = choices.find((row) => row.key === key);
      if (choice) {
        setCandidate(choice.value);
        setCandidateKey(key);
      }
    },
    ready,
    message,
    sourceChanged: Boolean(
      candidate && candidate.sourceFingerprint !== value.sourceFingerprint,
    ),
    restore: () => {
      if (candidate && !discardingRef.current) {
        restore(candidate);
        restoredKey.current = candidateKey;
        setCandidate(null);
        blocked.current = false;
      }
    },
    discard: async () => {
      if (discardingRef.current || !candidate) return;
      discardingRef.current = true;
      setDiscarding(true);
      try {
        guard();
        await protectEditor(key,"Borrador descartado",{
          item:candidate.item,weekdays:candidate.weekdays,repeatUntil:candidate.repeatUntil,
          sourceFingerprint:candidate.sourceFingerprint,
        });
        guard();
        if (!alive.current) return;
        await deleteTechnicalFormDraft(candidateKey, guard);
        const remaining = choices.filter((row) => row.key !== candidateKey);
        setChoices(remaining);
        setCandidate(remaining[0]?.value || null);
        setCandidateKey(remaining[0]?.key || "");
        blocked.current = remaining.length > 0;
        setMessage(
          remaining.length
            ? "Quedan otros borradores disponibles."
            : "Borrador anterior descartado. Puedes continuar desde el registro actual.",
        );
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "No se pudo descartar el borrador.",
        );
      } finally {
        discardingRef.current = false;
        if (alive.current) setDiscarding(false);
      }
    },
    beginSubmit: () => {
      submitting.current = true;
    },
    failed: () => {
      submitting.current = false;
      void persist();
    },
    saved: async () => {
      saved.current = true;
      try {
        const removals = [deleteTechnicalFormDraft(writeKey, guard)];
        if (restoredKey.current) removals.push(deleteTechnicalFormDraft(restoredKey.current, guard));
        await Promise.all(removals);
      } catch {
        if (alive.current)
          setMessage(
            "El registro se guardó; no se pudo limpiar su borrador local.",
          );
      }
    },
  };
}
