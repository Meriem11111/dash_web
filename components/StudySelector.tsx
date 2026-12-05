"use client";

import { useMemo, useTransition } from "react";
import Link from "@/components/NavigationLink";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import DataNotice from "@/components/DataNotice";
import EvidenceFilters, { type EvidenceFilterField } from "@/components/EvidenceFilters";
import EvidenceEmptyState from "@/components/EvidenceEmptyState";
import ShareEvidenceView from "@/components/ShareEvidenceView";
import NavigationStatus from "@/components/NavigationStatus";
import StudyReviewBadge from "@/components/StudyReviewBadge";
import { FILTER_KEYS, evidenceCellValue, evidenceFacets, matchesEvidence, safePublicationUrl, sortEvidence, type SortKey } from "@/lib/evidenceView";
import { useEvidenceView } from "@/lib/useEvidenceView";
import StudyExportButton from "@/components/StudyExportButton";
import type { StudySummary } from "@/lib/studySummary";
import { type Program, publicationUrl } from "@/lib/programs";

export default function StudySelector({ studies, revision, program, initialSelection, initialQuery = "" }: {
  studies: StudySummary[]; revision: string; program: Program; initialSelection: string[]; initialQuery?: string;
}) {
  const router = useRouter();
  const [isNavigating, startNavigation] = useTransition();
  const seed = new URLSearchParams({ program: program.slug });
  initialSelection.forEach(id => seed.append("study", id));
  const { view, update, query, selectStudies } = useEvidenceView(initialQuery || seed.toString());
  const selected = useMemo(() => new Set(new URLSearchParams(query).getAll("study").filter(id => studies.some(study => study.id === id))), [query, studies]);
  const filtered = useMemo(() => sortEvidence(studies.filter(study => matchesEvidence(study, view)), view.sort, view.direction), [studies, view]);
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const page = Math.min(view.page, pages);
  const rows = filtered.slice((page - 1) * 10, page * 10);
  const facets = useMemo(() => Object.fromEntries(FILTER_KEYS.map(key => [key, evidenceFacets(studies, view, key)])) as Record<typeof FILTER_KEYS[number], Record<string, number>>, [studies, view]);
  const filterFields: EvidenceFilterField[] = FILTER_KEYS.map((key, index) => ({
    key, label: ["Country", "Landscape scale", "Agroecological principle", "Impact domain"][index],
    chipLabel: ["Country", "Scale", "Principle", "Domain"][index], icon: (["globe", "layers", "leaf", "target"] as const)[index],
    value: view[key], options: Object.keys(facets[key]), counts: facets[key], allLabel: ["All countries", "All scales", "All principles", "All domains"][index],
    onChange: value => update({ [key]: value }),
  }));
  const clearFilters = () => update({ country: "All", scale: "All", principle: "All", domain: "All", q: "", page: 1, preview: "" });
  function toggle(id: string) { const next = new Set(selected); if (next.has(id)) next.delete(id); else next.add(id); selectStudies(next); }
  function explore() {
    if (!selected.size || isNavigating) return;
    const query = new URLSearchParams({ program: program.slug });
    selected.forEach(id => query.append("study", id));
    startNavigation(() => router.push(`/dashboard?${query}`));
  }
  function sortHeader(key: SortKey, label: string) {
    return <th aria-sort={view.sort === key ? view.direction === "asc" ? "ascending" : "descending" : "none"}><button type="button" className="table-sort" onClick={() => update({ sort: key, direction: view.sort === key && view.direction === "asc" ? "desc" : "asc" })}>{label}<span aria-hidden="true">{view.sort === key ? view.direction === "asc" ? "↑" : "↓" : "↕"}</span></button></th>;
  }
  return <main className="dashboard-main selector-main">
    <div className="breadcrumb"><Link href="/">Home</Link><span>/</span><Link href={`/programs/${program.slug}`}>{program.name}</Link><span>/</span>Technological innovations</div>
    <div className="page-heading"><div><p className="eyebrow">{program.name}</p><h1>Choose your studies.<br /><span>Build your evidence view.</span></h1><p className="intro">Select at least one study to explore in the dashboard.</p></div><div className="evidence-page-actions"><ShareEvidenceView key={query} /><StudyExportButton context={{ view: "innovations", query, revision }} disabled={!filtered.length} /></div></div>
    <DataNotice studies={studies} />
    <EvidenceFilters fields={filterFields} count={filtered.length} canReset={FILTER_KEYS.some(key => view[key] !== "All") || !!view.q} onReset={clearFilters} />
    {!studies.length ? <section className="program-empty"><p className="eyebrow">Program evidence</p><h2>Program studies are not available yet</h2><p>No records have been imported for this collection. Browse the source publications or choose another program.</p><div className="hero-actions"><Link href="/#programs" className="primary-button">Choose another program</Link><a className="outline-button" href={publicationUrl(program)} target="_blank" rel="noreferrer">See all publications</a></div></section> : <section className="visual-section">
      <div className="section-heading"><div><p className="eyebrow">The evidence base</p><h2>Technological innovations</h2><p>Selections stay with you as you filter and move between pages.</p></div></div>
      <div className="records-panel"><div className="records-toolbar"><label><span className="sr-only">Search study records</span><Icon name="search" /><input placeholder="Search studies, countries or authors…" value={view.q} onChange={event => update({ q: event.target.value }, true)} /></label><span>{filtered.length} records</span></div>
        {!!rows.length && <div className="table-scroll"><table className="selection-table"><thead><tr><th><input type="checkbox" aria-label="Select all studies on this page" checked={!!rows.length && rows.every(study => selected.has(study.id))} disabled={!rows.length} onChange={event => { const next = new Set(selected); rows.forEach(study => { if (event.target.checked) next.add(study.id); else next.delete(study.id); }); selectStudies(next); }} /></th>{sortHeader("Title", "Study")}{sortHeader("Countries", "Country")}{sortHeader("Year", "Year")}<th>Publication</th></tr></thead>
          <tbody>{rows.map(study => { const href = safePublicationUrl(study.Url); return <tr key={study.id} className={selected.has(study.id) ? "selected-row" : ""}><td><input type="checkbox" checked={selected.has(study.id)} onChange={() => toggle(study.id)} aria-label={`Select ${study.Title}`} /></td><td><button type="button" className="study-title-button" onClick={() => toggle(study.id)} aria-pressed={selected.has(study.id)}>{study.Title}</button><StudyReviewBadge extractedBy={study.Details?.extractedBy} /></td><td>{evidenceCellValue(study, "Countries") || "Unspecified"}</td><td>{study.Year || "Not supplied"}</td><td>{href ? <a href={href} target="_blank" rel="noreferrer">{study.Mock ? "View collection" : "View publication"}</a> : "Not supplied"}</td></tr>; })}</tbody></table></div>}
        {!rows.length && <EvidenceEmptyState onClear={clearFilters} />}
        {!!filtered.length && <div className="table-footer"><span>Showing {(page - 1) * 10 + 1}–{Math.min(page * 10, filtered.length)} of {filtered.length}</span><div><button type="button" disabled={page === 1} onClick={() => update({ page: page - 1 })}>Previous</button><span>Page {page} of {pages}</span><button type="button" disabled={page === pages} onClick={() => update({ page: page + 1 })}>Next</button></div></div>}
      </div>
    </section>}
    <div className="selection-dock"><div aria-live="polite"><strong>{selected.size} {selected.size === 1 ? "study" : "studies"} selected</strong><span>{selected.size ? "Ready to explore the connections" : "Select at least one study to continue"}</span></div><div className="dock-actions"><button type="button" className="text-button" disabled={!selected.size} onClick={() => selectStudies([])}>Clear selection</button><button type="button" className="primary-button" disabled={!selected.size || isNavigating} aria-busy={isNavigating} onClick={explore}>Explore in the dashboard <Icon name="arrow-right" /></button></div></div>
    <NavigationStatus pending={isNavigating} />
    <footer className="site-footer"><span>CIMMYT / CGIAR</span><Link href="/about">About &amp; methodology</Link><Link href="/#programs">All programs and initiatives</Link></footer>
  </main>;
}
