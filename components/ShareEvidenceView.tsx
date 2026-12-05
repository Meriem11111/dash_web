"use client";

import { useState } from "react";

export default function ShareEvidenceView() {
  const [status, setStatus] = useState("");
  const [fallback, setFallback] = useState("");
  async function share() {
    const url = window.location.href;
    try { await navigator.clipboard.writeText(url); setFallback(""); setStatus("Link copied"); }
    catch { setFallback(url); setStatus("Select and copy this link"); }
  }
  return <div className="share-evidence-view"><button type="button" className="outline-button" onClick={share}>Share this view</button><span role="status">{status}</span>{fallback && <input aria-label="Shareable view link" value={fallback} readOnly onFocus={event => event.currentTarget.select()} />}</div>;
}
