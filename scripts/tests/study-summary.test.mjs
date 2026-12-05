import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader();
const { summarizeStudy } = load("lib/studySummary");
const { getStudies } = load("lib/getStudies");
const { programs } = load("lib/programs");
const { scopeStudies } = load("lib/studyScope");
const { DEFAULT_VIEW, FILTER_KEYS, SORT_KEYS, matchesEvidence, evidenceFacets, sortEvidence } = load("lib/evidenceView");
const { datasetSummary } = load("lib/datasetSummary");
const { getStudyPins } = load("lib/studyLocations");
const EvidenceFlow = load("components/EvidenceFlow").default;
const EvidenceRecords = load("components/EvidenceRecords").default;
const full = await getStudies();
const summaries = full.map(summarizeStudy);
const ids = studies => studies.map(study => study.id);

function freeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

test("summary projection preserves every publication and all initial fields without mutating sources", () => {
  assert.equal(full.length, 351);
  assert.deepEqual(ids(summaries), ids(full));
  full.forEach((study, index) => {
    const original = JSON.stringify(study);
    const summary = summarizeStudy(freeze(structuredClone(study)));
    const { Details, ...topLevel } = study;
    assert.deepEqual(summary, { ...topLevel, Details: { authors: Details.authors, extractedBy: Details.extractedBy, extractedAt: Details.extractedAt } });
    assert.equal(JSON.stringify(study), original);
    assert.deepEqual(summaries[index], summary);
  });
  const copy = summarizeStudy(full.find(study => study.Details.authors.length));
  const source = full.find(study => study.id === copy.id);
  const original = JSON.stringify(source);
  copy.Countries.push("Projection-only value");
  copy.Details.authors.push("Projection-only author");
  if (copy.Locations.length) copy.Locations[0].name = "Projection-only location";
  assert.equal(JSON.stringify(source), original);
});

test("search, combined filters, every facet and every sort retain parity across all programs", () => {
  for (const program of [undefined, ...programs]) {
    const studies = scopeStudies(full, program);
    const compact = studies.map(summarizeStudy);
    const queries = new Set(["", "soil", "Kenya", "2020", "no-matching-study-999", ...studies.flatMap(study => study.Details.authors)]);
    const views = [...queries].map(q => ({ ...DEFAULT_VIEW, q }));
    for (const key of FILTER_KEYS) {
      const values = evidenceFacets(studies, DEFAULT_VIEW, key);
      for (const value of Object.keys(values)) views.push({ ...DEFAULT_VIEW, [key]: value });
    }
    for (const study of studies.slice(0, 10)) views.push({ ...DEFAULT_VIEW, country: study.Countries[0] || "All", principle: study.Principles[0] || "All", domain: study.Domains[0] || "All" });
    for (const view of views) {
      assert.deepEqual(ids(compact.filter(study => matchesEvidence(study, view))), ids(studies.filter(study => matchesEvidence(study, view))));
      for (const key of FILTER_KEYS) assert.deepEqual(evidenceFacets(compact, view, key), evidenceFacets(studies, view, key));
    }
    for (const key of SORT_KEYS) for (const direction of ["asc", "desc"]) {
      assert.deepEqual(ids(sortEvidence(compact, key, direction)), ids(sortEvidence(studies, key, direction)));
    }
    assert.deepEqual(datasetSummary(compact), datasetSummary(studies));
    assert.deepEqual(getStudyPins(compact), getStudyPins(studies));
  }
});

test("initial table and weighted chart markup are identical for full records and summaries", () => {
  const render = studies => ({
    flow: renderToStaticMarkup(createElement(EvidenceFlow, { studies, colorLabels: [...new Set(full.flatMap(study => study.Principles))].sort(), selected: { country: "All", principle: "All", domain: "All" }, onPick() {} })),
    records: renderToStaticMarkup(createElement(EvidenceRecords, { studies: sortEvidence(studies, "Title", "asc"), view: DEFAULT_VIEW, onChange() {}, onClear() {} })),
  });
  assert.deepEqual(render(summaries), render(full));
});

test("summary allowlists exclude private additions at record, detail and location boundaries", () => {
  const original = full.find(study => study.Locations.length);
  const candidate = structuredClone(original);
  candidate.internal_notes = "PRIVATE_SENTINEL";
  candidate.Details.reviewer_notes = "PRIVATE_SENTINEL";
  candidate.Locations[0].internal_notes = "PRIVATE_SENTINEL";
  const summary = summarizeStudy(candidate);
  assert.deepEqual(summary, summarizeStudy(original));
  assert.doesNotMatch(JSON.stringify(summary), /PRIVATE_SENTINEL/);
});
