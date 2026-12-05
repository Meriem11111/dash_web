"use client";

import { useCallback, useSyncExternalStore } from "react";
import { readEvidenceView, updateEvidenceQuery, type EvidenceView } from "@/lib/evidenceView";

const eventName = "evidence-view-change";
function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(eventName, listener);
  return () => { window.removeEventListener("popstate", listener); window.removeEventListener(eventName, listener); };
}
const snapshot = () => window.location.search;

export function useEvidenceView(initialQuery = "") {
  const query = useSyncExternalStore(subscribe, snapshot, () => initialQuery);
  const view = readEvidenceView(query);
  const update = useCallback((patch: Partial<EvidenceView>, replace = false) => {
    const next = updateEvidenceQuery(window.location.search, patch);
    const href = `${window.location.pathname}${next ? `?${next}` : ""}${window.location.hash}`;
    if (replace) window.history.replaceState(null, "", href);
    else window.history.pushState(null, "", href);
    window.dispatchEvent(new Event(eventName));
  }, []);
  const selectStudies = useCallback((ids: Iterable<string>) => {
    const params = new URLSearchParams(window.location.search);
    params.delete("study");
    for (const id of new Set(ids)) params.append("study", id);
    const search = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
    window.dispatchEvent(new Event(eventName));
  }, []);
  return { view, update, query, selectStudies };
}
