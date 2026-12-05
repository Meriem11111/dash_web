"use client";

import { useEffect, useState } from "react";
import StudyPreviewDrawer from "@/components/StudyPreviewDrawer";
import type { Study } from "@/lib/getStudies";
import type { StudySummary } from "@/lib/studySummary";
import type { StudyRequest } from "@/lib/studyRequests";
import { requestStudyResponse, StudyResponseError } from "@/lib/studyClient";

type Props = { summary?: StudySummary; initialStudy?: Study; context: StudyRequest; onClose: () => void };

export default function StudyPreview({ summary, initialStudy, context, onClose }: Props) {
  if (!summary) return null;
  // Pagination and sorting do not change a study's membership in the current view.
  const params = new URLSearchParams(context.query);
  for (const key of ["preview", "page", "sort", "direction"]) params.delete(key);
  const query = params.toString();
  return <PreviewRequest key={JSON.stringify([context.view, context.revision, query, summary.id])}
    summary={summary} initialStudy={initialStudy?.id === summary.id ? initialStudy : undefined}
    context={{ ...context, query }} onClose={onClose} />;
}

function PreviewRequest({ summary, initialStudy, context, onClose }: Props & { summary: StudySummary }) {
  const [result, setResult] = useState<{ study?: Study; error?: Error }>(() => ({ study: initialStudy }));
  const [attempt, setAttempt] = useState(0);
  const { view, query, revision } = context;
  const id = summary.id;
  useEffect(() => {
    if (initialStudy) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await requestStudyResponse("detail", { view, query, revision, id }, controller.signal);
        const body: { study: Study } = await response.json();
        if (!body.study || body.study.id !== id) throw new Error("The complete study record could not be loaded. Please try again.");
        if (!controller.signal.aborted) setResult({ study: body.study });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ error: error instanceof Error ? error : new Error("The study record could not be loaded. Please try again.") });
      }
    }
    // A cancelled mount (including development Strict Mode) must not start a request.
    queueMicrotask(() => { if (!controller.signal.aborted) void load(); });
    return () => controller.abort();
  }, [id, initialStudy, view, query, revision, attempt]);
  const reload = result.error instanceof StudyResponseError && result.error.status === 409;
  return <StudyPreviewDrawer summary={summary} study={result.study} loading={!result.study && !result.error}
    error={result.error?.message} reload={reload} onRetry={() => {
      if (reload) { window.location.reload(); return; }
      setResult({}); setAttempt(value => value + 1);
    }} onClose={onClose} />;
}
