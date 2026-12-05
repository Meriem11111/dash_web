"use client";

import type { StudySummary } from "@/lib/studySummary";
import { evidenceCellValue, type EvidenceView, type SortKey } from "@/lib/evidenceView";
import Icon from "@/components/Icon";
import EvidenceEmptyState from "@/components/EvidenceEmptyState";
import StudyReviewBadge from "@/components/StudyReviewBadge";

const columns: { key: SortKey; label: string }[] = [
  { key: "Title", label: "Study" }, { key: "Countries", label: "Country" }, { key: "Year", label: "Year" },
  { key: "Scale", label: "Scale" }, { key: "Principles", label: "Principle" }, { key: "Domains", label: "Impact domain" },
];

export default function EvidenceRecords({ studies, view, onChange, onClear }: {
  studies: StudySummary[]; view: EvidenceView; onChange: (patch: Partial<EvidenceView>, replace?: boolean) => void; onClear: () => void;
}) {
  const pages = Math.max(1, Math.ceil(studies.length / 10));
  const page = Math.min(view.page, pages);
  const rows = studies.slice((page - 1) * 10, page * 10);
  const sortLabel = columns.find(column => column.key === view.sort)?.label;
  const sortOrder = view.sort === "Year" ? view.direction === "asc" ? "oldest first" : "newest first" : view.direction === "asc" ? "A–Z" : "Z–A";
  return <div className="records-panel">
    <div className="records-toolbar"><label><span className="sr-only">Search study records</span><Icon name="search" /><input placeholder="Search titles, countries, authors or principles…" value={view.q} onChange={event => onChange({ q: event.target.value }, true)} /></label><span role="status">{studies.length} records · {sortLabel}: {sortOrder}</span></div>
    {!!rows.length && <div className="table-scroll"><table className="evidence-records-table"><thead><tr>{columns.map(column => <th key={column.key} aria-sort={view.sort === column.key ? view.direction === "asc" ? "ascending" : "descending" : "none"}><button type="button" className="table-sort" title={`Sort by ${column.label} ${column.key === "Year" ? view.sort === column.key && view.direction === "asc" ? "(newest first)" : "(oldest first)" : view.sort === column.key && view.direction === "asc" ? "(Z–A)" : "(A–Z)"}`} onClick={() => onChange({ sort: column.key, direction: view.sort === column.key && view.direction === "asc" ? "desc" : "asc" })}>{column.label}<span aria-hidden="true">{view.sort === column.key ? view.direction === "asc" ? "↑" : "↓" : "↕"}</span></button></th>)}</tr></thead>
      <tbody>{rows.map(study => <tr key={study.id} className="preview-record-row" onClick={() => onChange({ preview: study.id })}>
        <td><button type="button" className="study-title-button" aria-label={`Preview ${study.Title}`} onClick={event => { event.stopPropagation(); onChange({ preview: study.id }); }}>{study.Title}</button><StudyReviewBadge extractedBy={study.Details?.extractedBy} /></td>
        <td>{evidenceCellValue(study, "Countries") || "Unspecified"}</td><td>{evidenceCellValue(study, "Year") || "Not supplied"}</td><td><span className="scale-tag">{evidenceCellValue(study, "Scale") || "Unspecified"}</span></td><td>{evidenceCellValue(study, "Principles") || "Unspecified"}</td><td>{evidenceCellValue(study, "Domains") || "Unspecified"}</td>
      </tr>)}</tbody></table></div>}
    {!rows.length && <EvidenceEmptyState onClear={onClear} />}
    {!!studies.length && <div className="table-footer"><span>Showing {(page - 1) * 10 + 1}–{Math.min(page * 10, studies.length)} of {studies.length} records</span><div><button type="button" disabled={page === 1} onClick={() => onChange({ page: page - 1 })}>Previous</button><span>Page {page} of {pages}</span><button type="button" disabled={page === pages} onClick={() => onChange({ page: page + 1 })}>Next</button></div></div>}
  </div>;
}
