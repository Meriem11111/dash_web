"use client";

import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { downloadStudies } from "@/lib/downloadStudies";
import { StudyResponseError } from "@/lib/studyClient";
import type { StudyRequest } from "@/lib/studyRequests";

export default function StudyExportButton({ context, disabled }: { context: StudyRequest; disabled: boolean }) {
  const controller = useRef<AbortController | null>(null);
  const [pendingKey, setPendingKey] = useState<string>();
  const [failure, setFailure] = useState<{ key: string; error: Error }>();
  const id = useId();
  // Only changes to exported rows/order cancel a download. Pagination, previews
  // and the picker's checked IDs do not change its CSV contents.
  const params = new URLSearchParams(context.query);
  params.delete("page"); params.delete("preview");
  if (context.view === "innovations") params.delete("study");
  const requestKey = JSON.stringify({ ...context, query: params.toString() });
  const pending = pendingKey === requestKey;
  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, [requestKey]);
  const error = failure?.key === requestKey ? failure.error : undefined;
  const changed = error instanceof StudyResponseError && error.status === 409;
  async function exportStudies() {
    if (controller.current || disabled) return;
    const current = new AbortController();
    controller.current = current;
    setPendingKey(requestKey); setFailure(undefined);
    try { await downloadStudies(context, current.signal); }
    catch (error) {
      if (!current.signal.aborted) setFailure({ key: requestKey, error: error instanceof Error ? error : new Error("The CSV could not be downloaded. Please try again.") });
    } finally {
      if (controller.current === current) { controller.current = null; setPendingKey(undefined); }
    }
  }
  return <div className="study-export-control">
    <button type="button" className="outline-button" disabled={disabled || pending} aria-busy={pending}
      aria-describedby={pending ? id : error ? `${id}-error` : undefined} onClick={() => { void exportStudies(); }}>
      Export CSV <Icon name="download" />
    </button>
    <span id={id} className="sr-only" role="status" aria-live="polite">{pending ? "Preparing complete CSV export…" : ""}</span>
    {error && <div id={`${id}-error`} className="study-export-error" role="alert"><p>{error.message}</p>{changed && <button type="button" className="text-button" onClick={() => window.location.reload()}>Reload page</button>}</div>}
  </div>;
}
