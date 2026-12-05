"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/NavigationLink";
import EvidenceFilters, { type EvidenceFilterField } from "@/components/EvidenceFilters";
import DataNotice from "@/components/DataNotice";
import SiteHeader from "@/components/SiteHeader";
import EvidenceScreenshot from "@/components/EvidenceScreenshot";
import EvidenceFlow, { type FlowKind } from "@/components/EvidenceFlow";
import EvidenceRecords from "@/components/EvidenceRecords";
import StudyPreview from "@/components/StudyPreview";
import ShareEvidenceView from "@/components/ShareEvidenceView";
import { findProgram } from "@/lib/programs";
import { DEFAULT_VIEW, FILTER_KEYS, evidenceFacets, matchesEvidence, sortEvidence } from "@/lib/evidenceView";
import { useEvidenceView } from "@/lib/useEvidenceView";
import StudyExportButton from "@/components/StudyExportButton";
import type { Study } from "@/lib/getStudies";
import type { StudySummary } from "@/lib/studySummary";
import type { StudyPin } from "@/lib/studyLocations";

const CountryMap = dynamic(() => import("@/components/CountryMap"), { ssr: false, loading: () => <div className="map-loading">Loading geographical coverage…</div> });

export default function Dashboard({ studies, initialPreview, studyPins, revision, selected = false, programSlug, initialQuery = "" }: {
  studies: StudySummary[]; initialPreview?: Study; studyPins: StudyPin[]; revision: string; selected?: boolean; programSlug?: string; initialQuery?: string;
}) {
  const { view, update, query } = useEvidenceView(initialQuery);
  const program = findProgram(programSlug);
  const editQuery = new URLSearchParams();
  if (program) editQuery.set("program", program.slug);
  if (selected) studies.forEach(study => editQuery.append("study", study.id));
  const principles = useMemo(() => [...new Set(studies.flatMap(study => study.Principles))].sort(), [studies]);
  const { country, scale, principle, domain, q } = view;
  const mapStudies = useMemo(() => {
    const mapView = { ...DEFAULT_VIEW, scale, principle, domain, q };
    return studies.filter(study => matchesEvidence(study, mapView));
  }, [studies, scale, principle, domain, q]);
  const filteredStudies = useMemo(() => studies.filter(study => matchesEvidence(study, { ...DEFAULT_VIEW, country, scale, principle, domain, q })), [studies, country, scale, principle, domain, q]);
  const hasResults = filteredStudies.length > 0;
  const [hasMountedMap, setHasMountedMap] = useState(hasResults);
  if (hasResults && !hasMountedMap) setHasMountedMap(true);
  const sortedStudies = useMemo(() => sortEvidence(filteredStudies, view.sort, view.direction), [filteredStudies, view.sort, view.direction]);
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const study of mapStudies) for (const country of study.Countries) result[country] = (result[country] ?? 0) + 1;
    return result;
  }, [mapStudies]);
  const facets = useMemo(() => Object.fromEntries(FILTER_KEYS.map(key => [key, evidenceFacets(studies, { ...DEFAULT_VIEW, country, scale, principle, domain, q }, key)])) as Record<typeof FILTER_KEYS[number], Record<string, number>>, [studies, country, scale, principle, domain, q]);
  const filterFields: EvidenceFilterField[] = [
    { key: "country", label: "Country", icon: "globe", value: view.country, options: Object.keys(facets.country), counts: facets.country, allLabel: "All countries", onChange: country => update({ country }) },
    { key: "scale", label: "Landscape scale", chipLabel: "Scale", icon: "layers", value: view.scale, options: Object.keys(facets.scale), counts: facets.scale, allLabel: "All scales", onChange: scale => update({ scale }) },
    { key: "principle", label: "Agroecological principle", chipLabel: "Principle", icon: "leaf", value: view.principle, options: Object.keys(facets.principle), counts: facets.principle, allLabel: "All principles", onChange: principle => update({ principle }) },
    { key: "domain", label: "Impact domain", chipLabel: "Domain", icon: "target", value: view.domain, options: Object.keys(facets.domain), counts: facets.domain, allLabel: "All domains", onChange: domain => update({ domain }) },
  ];
  const selectCountry = useCallback((country: string) => update({ country }), [update]);
  const closePreview = useCallback(() => update({ preview: "" }, true), [update]);
  const clearFilters = useCallback(() => update({ country: "All", scale: "All", principle: "All", domain: "All", q: "", page: 1, preview: "" }), [update]);
  const flowSelected = useMemo(() => ({ country: view.country, principle: view.principle, domain: view.domain }), [view.country, view.principle, view.domain]);
  const onPick = useCallback((kind: FlowKind, value: string) => {
    if (kind === "country") update({ country: view.country === value ? "All" : value });
    else if (kind === "principle") update({ principle: view.principle === value ? "All" : value });
    else update({ domain: view.domain === value ? "All" : value });
  }, [update, view.country, view.principle, view.domain]);
  const activeStudy = filteredStudies.find(study => study.id === view.preview);
  const withoutCountry = filteredStudies.filter(study => !study.Countries.length).length;
  return <div className="dashboard app-bg">
    <SiteHeader active="dashboard" program={program} />
    <main id="top" className="dashboard-main">
      <div className="breadcrumb"><Link href="/">Home</Link><span>/</span>Evidence synthesis</div>
      {selected && <div className="selection-banner"><span>Selected evidence · {studies.length} {studies.length === 1 ? "study" : "studies"}{program ? ` · ${program.name}` : ""}</span><div><Link href={program ? `/innovations?${editQuery}` : "/#programs"}>{program ? "Edit selection →" : "Choose a program →"}</Link><Link href="/dashboard">View all studies ↗</Link></div></div>}
      <div className="page-heading"><div><p className="eyebrow">{program?.name ?? "Across the evidence base"}</p><h1>See the evidence.<br /><span>Follow the connections.</span></h1><p className="intro">Explore how agroecological principles connect to environmental,<br className="desktop-break" /> economic and social outcomes across landscapes.</p></div><ShareEvidenceView key={JSON.stringify(view)} /></div>
      <DataNotice studies={filteredStudies} />
      <section className="stats-strip" aria-label="Evidence summary" aria-live="polite">
        <Stat number={filteredStudies.length} label="Studies in view" note={`from ${studies.length} study records`} />
        <Stat number={new Set(filteredStudies.flatMap(study => study.Countries)).size} label="Countries represented" note="across the evidence base" />
        <Stat number={new Set(filteredStudies.flatMap(study => study.Principles)).size} label="Agroecological principles" note="linked to landscape outcomes" />
        <Stat number={new Set(filteredStudies.flatMap(study => study.Domains)).size} label="Impact domains" note="dimensions of change" />
      </section>
      <EvidenceFilters fields={filterFields} count={filteredStudies.length} canReset={FILTER_KEYS.some(key => view[key] !== DEFAULT_VIEW[key]) || !!view.q} onReset={clearFilters} />
        <section id="coverage" className="visual-section" hidden={!hasResults}><div className="section-heading"><div><p className="eyebrow">01 / Geographical coverage</p><h2>Where the evidence comes from</h2><p>Select a country to focus your view, or open a study pin to explore its location. Use the tabs to explore each region.</p></div></div><EvidenceScreenshot kind="map">{(hasResults || hasMountedMap) && <CountryMap counts={counts} studies={filteredStudies} studyPins={studyPins} selected={view.country} active={hasResults} onSelect={selectCountry} />}</EvidenceScreenshot><p className="map-note">Map shading reflects the search, scale, principle and domain filters. Pins reflect all active filters and selected studies. Country selection focuses the pins, flow and study records.{withoutCountry > 0 && <> {withoutCountry} {withoutCountry == 1 ? "record has" : "records have"} no country metadata and {withoutCountry == 1 ? "is" : "are"} included in the records and flow, but cannot be shaded on the country map.</>}</p></section>
      {hasResults && <>
        <section id="evidence-flow" className="visual-section"><div className="section-heading"><div><p className="eyebrow">02 / Connected evidence</p><h2>From place to practice to impact</h2><p>Trace the relationships within the studies. Select a segment to explore it.</p></div></div><EvidenceScreenshot kind="chart"><div className="flow-panel"><EvidenceFlow studies={filteredStudies} colorLabels={principles} selected={flowSelected} onPick={onPick} /></div></EvidenceScreenshot></section>
      </>}
      <section id="records" className="visual-section"><div className="section-heading"><div><p className="eyebrow">03 / The evidence base</p><h2>Evidence records</h2><p>Select a row to preview its full record. Sort a column or download all matching records.</p></div><StudyExportButton context={{ view: "dashboard", query, revision }} disabled={!sortedStudies.length} /></div><EvidenceRecords studies={sortedStudies} view={view} onChange={update} onClear={clearFilters} /></section>
      <footer className="site-footer"><span>CIMMYT / CGIAR</span><Link href="/about">About &amp; methodology</Link><a href="#top">Back to top ↑</a></footer>
    </main>
    <StudyPreview summary={activeStudy} initialStudy={initialPreview} context={{ view: "dashboard", query, revision }} onClose={closePreview} />
  </div>;
}
function Stat({ number, label, note }: { number: number; label: string; note: string }) { return <div className="stat"><strong>{String(number).padStart(2, "0")}</strong><div><p>{label}</p><span>{note}</span></div></div>; }
