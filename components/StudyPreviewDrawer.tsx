"use client";

import { useEffect, useRef } from "react";
import type { Study } from "@/lib/getStudies";
import type { StudySummary } from "@/lib/studySummary";
import { safePublicationUrl } from "@/lib/evidenceView";
import ShareEvidenceView from "@/components/ShareEvidenceView";
import StudyReviewBadge from "@/components/StudyReviewBadge";
import { displayExtractionSource, studyReview } from "@/lib/studyReview";
import { programs, matchesCollection, publicationUrl } from "@/lib/programs";
import type { SourceExcerpt } from "@/lib/studyDetails";

function Excerpts({ sources }: { sources: SourceExcerpt[] }) {
  return sources.map((source, index) => <blockquote key={index}><p>{source.quote}</p><cite>{[
    source.page !== null ? `Page ${source.page}` : "",
    source.charStart !== null ? `Text characters ${source.charStart}${source.charEnd !== null ? `–${source.charEnd}` : ""}` : "",
    source.match ? `Quote match: ${source.match}` : "",
  ].filter(Boolean).join(" · ") || "Text position not supplied"}</cite></blockquote>);
}

export default function StudyPreviewDrawer({ study, summary = study, loading = false, error, reload = false, onRetry, onClose }: {
  study?: Study; summary?: StudySummary; loading?: boolean; error?: string; reload?: boolean; onRetry?: () => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = summary?.id;
  useEffect(() => {
    const dialog = ref.current;
    if (!id || !dialog) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && document.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
    };
  }, [id]);
  if (!summary) return null;
  const details = study?.Details;
  const url = safePublicationUrl(summary.Url);
  const field = (label: string, value: string | undefined) => <div><dt>{label}</dt><dd>{value || "Not supplied"}</dd></div>;
  return <dialog ref={ref} className="study-preview-drawer" aria-labelledby="study-preview-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="study-preview-inner">
      <header className="study-preview-header"><span>Study record{summary.Mock ? " · Simulated preview" : ""}</span><button type="button" className="drawer-close" onClick={onClose} aria-label="Close study preview" autoFocus>×</button></header>
      <h2 id="study-preview-title">{summary.Title}</h2>
      <StudyReviewBadge extractedBy={summary.Details.extractedBy} />
      {studyReview(summary.Details.extractedBy).status === "model-unreviewed" && <p className="preview-demo-note">These model labels have not been manually reviewed. Inspect the supporting quotes before using them as evidence.</p>}
      {summary.Mock && <p className="preview-demo-note">This is a simulated record. Its classifications and locations are examples, not research findings.</p>}
      <p className="preview-identifier">Record ID: {summary.id}</p>
      <div className="preview-actions">{url && <a className="outline-button" href={url} target="_blank" rel="noreferrer">{summary.Mock ? "View program collection" : "Read publication"}</a>}<ShareEvidenceView /></div>
      {loading && <section role="status" aria-live="polite" aria-busy="true"><p><span className="study-detail-spinner route-loading-spinner" aria-hidden="true" />Loading complete study record…</p></section>}
      {error && <section role="alert"><p>{error}</p><button type="button" className="outline-button" onClick={() => {
        ref.current?.querySelector<HTMLButtonElement>(".drawer-close")?.focus({ preventScroll: true });
        onRetry?.();
      }}>{reload ? "Reload page" : "Try again"}</button></section>}
      {study && <>
      <section><h3>Publication</h3><dl className="preview-fields">
        {field("Authors", details?.authors.join("; "))}{field("Affiliations", details?.affiliations.join("; "))}
        {field("Publication date", details?.issued || study.Year)}{field("Document type", details?.documentType)}
        {field("Language", details?.language)}{field("Access rights", details?.accessRights)}{field("License", details?.license)}{field("Handle", details?.handle)}
        {field("Abstract", details?.abstract)}
      </dl></section>
      <section><h3>Evidence coverage</h3><dl className="preview-fields">
        {field("Countries", study.Countries.join(", "))}{field("Regions", study.Regions.join(", "))}{field("Scale", study.Scale)}
        {field("Principles", study.Principles.join(", "))}{field("Impact domains", study.Domains.join(", "))}
        <div><dt>Collections</dt><dd>{study.Collections.length ? study.Collections.map(collection => {
          const program = programs.find(program => matchesCollection(collection, program));
          return <div key={collection}>{program ? <><a href={`/programs/${program.slug}`}>{program.name}</a> · <a href={publicationUrl(program)} target="_blank" rel="noreferrer">CGSpace collection</a><span className="preview-collection-id">{collection}</span></> : collection}</div>;
        }) : "Not supplied"}</dd></div>
        {field("Technological innovation", study.Innovation)}{field("Innovation description", details?.innovationName)}{field("Innovation count", details?.innovationCount)}
      </dl></section>
      <section><h3>Classifications and source excerpts</h3><p className="preview-help">Select a label to see its supporting quotes and positions in the extracted text. Confidence describes the classification; it is not a rating of study quality or proof of effectiveness.</p>
        {details?.classifications.length ? details.classifications.map((item, index) => <details className="preview-classification" key={`${item.kind}:${item.label}:${index}`}>
          <summary><strong>{item.kind}: {item.label}</strong><span className="classification-meta">{[item.direction ? `Direction: ${item.direction}` : "", item.assessmentBasis ? `Basis: ${item.assessmentBasis}` : "", `${item.provenance.length} source ${item.provenance.length === 1 ? "quote" : "quotes"}`].filter(Boolean).join(" · ")}</span></summary>
          <p>{item.confidence ? `Confidence: ${item.confidence}` : "Confidence not supplied"}</p>
          {item.provenance.length ? <Excerpts sources={item.provenance} /> : <p>No supporting quote was supplied.</p>}
        </details>) : <p>Classification details were not supplied.</p>}
      </section>
      <section><h3>Study locations</h3>{details?.places.length ? <><h4>Places mentioned in the text</h4><ul className="preview-places">{details.places.map((place, index) => <li key={index}>{place.name}{place.adminLevel ? ` · ${place.adminLevel}` : ""}</li>)}</ul><p>Place mentions are extracted text, not verified study coordinates.</p></> : <p>No named places were supplied.</p>}{study.Locations.length ? study.Locations.map((site, index) => <article key={index} className="preview-location"><h4>{site.name}</h4><p>{site.country} · {site.lat}, {site.lon}</p><p>{site.mock ? "Illustrative coordinates" : `Precision: ${site.precision}`}{site.source ? ` · ${site.source}` : ""}</p></article>) : <p>No valid coordinates were supplied. This study remains included in the evidence records.</p>}{!!details?.locationProvenance.length && <details className="preview-classification"><summary>Location source quotes ({details.locationProvenance.length})</summary><Excerpts sources={details.locationProvenance} /></details>}</section>
      <section><h3>Data provenance</h3><dl className="preview-fields">{field("Extraction date", details?.extractedAt)}{field("Extracted by", displayExtractionSource(details?.extractedBy))}{field("Rulebook version", details?.rulebookVersion)}{field("Schema version", details?.schemaVersion)}</dl></section>
      </>}
    </div>
  </dialog>;
}
