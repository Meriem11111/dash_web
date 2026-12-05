import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader();
const { DEFAULT_VIEW, SORT_KEYS, evidenceCellValue, readEvidenceView, updateEvidenceQuery, queryString, evidenceFacets, matchesEvidence, sortEvidence, studiesCsv } = load("lib/evidenceView");
const { normalizeStudies } = load("lib/normalizeStudies");
const { datasetSummary } = load("lib/datasetSummary");
const EvidenceFilters = load("components/EvidenceFilters").default;
const EvidenceRecords = load("components/EvidenceRecords").default;
const record = (id, countries, principle, domain, year) => ({
  deterministic: { item_uuid: id, title: `Study ${id}`, country: countries, issued: year, authors: ["Researcher A"] },
  probabilistic: { scale: { value: "farm" }, agroecological_principles: [{ code: principle }], impact_domains: [{ code: domain }] },
});
const studies = normalizeStudies([
  record("a", ["Kenya"], "Diversity", "Environment", "2024"),
  record("b", ["Kenya", "Uganda"], "Efficiency", "Environment", "2026"),
  record("c", ["Rwanda"], "Diversity", "Economic", "2025"),
]);

test("shared views round-trip filters, search, sorting, page and preview while preserving program and repeated study IDs", () => {
  const source = "program=agroecology&study=a&study=b";
  const next = updateEvidenceQuery(source, { country: "Kenya", principle: "Diversity", q: "soil & water", sort: "Year", direction: "desc", page: 2, preview: "a" });
  const params = new URLSearchParams(next);
  assert.equal(params.get("program"), "agroecology");
  assert.deepEqual(params.getAll("study"), ["a", "b"]);
  assert.deepEqual(readEvidenceView(next), { ...DEFAULT_VIEW, country: "Kenya", principle: "Diversity", q: "soil & water", sort: "Year", direction: "desc", page: 2, preview: "a" });
  assert.deepEqual(new URLSearchParams(queryString({ program: "agroecology", study: ["a", "b"], country: "Kenya" })).getAll("study"), ["a", "b"]);
});

test("changing a filter resets pagination and stale previews; clearing preserves selected-study scope", () => {
  const changed = updateEvidenceQuery("program=p&study=a&country=Kenya&page=3&preview=a&sort=Year&direction=desc", { principle: "Efficiency" });
  assert.equal(readEvidenceView(changed).page, 1);
  assert.equal(readEvidenceView(changed).preview, "");
  const clear = updateEvidenceQuery(changed, { country: "All", principle: "All", q: "" });
  assert.equal(new URLSearchParams(clear).get("study"), "a");
  assert.equal(readEvidenceView(clear).sort, "Year");
});

test("malformed sorting and pagination cannot break the view", () => {
  for (const value of ["0", "-1", "NaN", "Infinity", "1.5", "999999999999999999999999999999"]) assert.equal(readEvidenceView(`page=${value}`).page, 1);
  assert.equal(readEvidenceView("sort=__proto__&direction=bad").sort, "Title");
  assert.equal(readEvidenceView("direction=bad").direction, "asc");
});

test("facet counts apply other filters and count each study once per option", () => {
  const view = { ...DEFAULT_VIEW, country: "Kenya", principle: "Diversity" };
  assert.deepEqual(evidenceFacets(studies, view, "country"), { All: 2, Kenya: 1, Uganda: 0, Rwanda: 1 });
  assert.deepEqual(evidenceFacets(studies, view, "domain"), { All: 1, Environment: 1, Economic: 0 });
  assert.deepEqual(evidenceFacets(studies, { ...view, q: "Researcher A" }, "country"), evidenceFacets(studies, view, "country"));
  assert.equal(evidenceFacets(studies, { ...view, q: "nothing matches" }, "country").All, 0);
  assert.deepEqual(studies.filter(study => matchesEvidence(study, view)).map(study => study.id), ["a"]);
});

test("zero-count filter options are disabled while an active empty filter remains removable", () => {
  const html = renderToStaticMarkup(createElement(EvidenceFilters, { fields: [{ key: "country", label: "Country", icon: "globe", value: "Kenya", options: ["Kenya", "Rwanda"], counts: { All: 2, Kenya: 2, Rwanda: 0 }, allLabel: "All countries", onChange() {} }], count: 2, onReset() {} }));
  assert.match(html, /Kenya \(2\)/);
  assert.match(html, /value="Rwanda" disabled="">Rwanda \(0\)/);
  assert.match(html, /Remove Country filter: Kenya/);
});

test("year sorting is numeric, stable and leaves missing values at the end in both directions", () => {
  const input = [...studies, { ...studies[0], id: "missing", Year: "" }];
  assert.deepEqual(sortEvidence(input, "Year", "desc").map(study => study.id), ["b", "c", "a", "missing"]);
  assert.deepEqual(sortEvidence(input, "Year", "asc").map(study => study.id), ["a", "c", "b", "missing"]);
  assert.deepEqual(input.map(study => study.id), ["a", "b", "c", "missing"]);
});

for (const column of SORT_KEYS) {
  test(`${column} sorts in both directions, breaks ties by title and keeps missing values last`, () => {
    const arrayColumn = ["Countries", "Principles", "Domains"].includes(column);
    const make = (id, title, value) => ({ ...studies[0], id, Title: title, [column]: arrayColumn ? value ? [value] : [] : value });
    const [first, middle, last] = column === "Year" ? ["9", "10", "2026"] : ["alpha", "Éclair", "Zulu"];
    const input = column === "Title" ? [
      make("z", last, last), make("e", middle, middle), make("a", first, first), make("missing", "", "  "),
    ] : [
      make("1", "Zulu study", middle), make("2", "Alpha study", middle),
      make("z", "Last study", last), make("a", "First study", first),
      make("missing", "Missing study", column === "Scale" ? "Unspecified" : ""),
    ];
    const original = JSON.stringify(input);
    assert.deepEqual(sortEvidence(input, column, "asc").map(s => s.id), column === "Title" ? ["a", "e", "z", "missing"] : ["a", "2", "1", "z", "missing"]);
    assert.deepEqual(sortEvidence(input, column, "desc").map(s => s.id), column === "Title" ? ["z", "e", "a", "missing"] : ["z", "2", "1", "a", "missing"]);
    assert.equal(JSON.stringify(input), original, "sorting must preserve source records and array order");
  });
}

test("multi-label columns display and sort alphabetically regardless of JSON label order", () => {
  for (const column of ["Countries", "Principles", "Domains"]) {
    const input = [
      { ...studies[0], id: "1", Title: "Zulu study", [column]: ["Zulu", "Alpha"] },
      { ...studies[0], id: "2", Title: "Alpha study", [column]: ["Alpha", "Zulu"] },
      { ...studies[0], id: "3", Title: "Beta study", [column]: ["Beta"] },
    ];
    assert.equal(evidenceCellValue(input[0], column), "Alpha, Zulu");
    assert.deepEqual(sortEvidence(input, column, "asc").map(s => s.id), ["2", "1", "3"]);
    assert.deepEqual(sortEvidence(input, column, "desc").map(s => s.id), ["3", "2", "1"]);
    const html = renderToStaticMarkup(createElement(EvidenceRecords, { studies: input, view: DEFAULT_VIEW, onChange() {}, onClear() {} }));
    assert.match(html, /Alpha, Zulu/);
    assert.doesNotMatch(html, /Zulu, Alpha/);
  }
});

// Exercise each rendered header's real handler through query updates and pagination.
const findElements = (node, predicate) => {
  if (Array.isArray(node)) return node.flatMap(child => findElements(child, predicate));
  if (!node || typeof node !== "object") return [];
  return [...(predicate(node) ? [node] : []), ...findElements(node.props?.children, predicate)];
};

test("every column button toggles sorting across the full catalogue before pagination", () => {
  const directory = new URL("../../data/study-records/", import.meta.url);
  const catalogue = normalizeStudies(readdirSync(directory).filter(file => file.endsWith(".json")).flatMap(file => JSON.parse(readFileSync(new URL(file, directory), "utf8"))));
  for (const column of SORT_KEYS) {
    let query = "program=agroecology&country=Kenya&page=3&preview=old";
    // Start with another active column so the first click always requests ascending order.
    query = updateEvidenceQuery(query, { sort: column === "Title" ? "Year" : "Title", page: 3 });
    for (const direction of ["asc", "desc", "asc"]) {
      const view = readEvidenceView(query);
      const tree = EvidenceRecords({ studies: sortEvidence(catalogue, view.sort, view.direction), view, onChange: patch => { query = updateEvidenceQuery(query, patch); }, onClear() {} });
      const headers = findElements(tree, node => node.type === "th");
      findElements(headers[SORT_KEYS.indexOf(column)], node => node.type === "button")[0].props.onClick();
      const next = readEvidenceView(query);
      assert.equal(next.sort, column);
      assert.equal(next.direction, direction);
      assert.equal(next.page, 1);
      assert.equal(next.preview, "");
      assert.equal(next.country, "Kenya");
      assert.equal(new URLSearchParams(query).get("program"), "agroecology");
      const ordered = sortEvidence(catalogue, next.sort, next.direction);
      const result = EvidenceRecords({ studies: ordered, view: next, onChange() {}, onClear() {} });
      const rows = findElements(result, node => node.type === "tr" && node.props.className === "preview-record-row");
      assert.deepEqual(rows.map(row => row.key), ordered.slice(0, 10).map(study => study.id));
      assert.equal(findElements(result, node => node.type === "th")[SORT_KEYS.indexOf(column)].props["aria-sort"], direction === "asc" ? "ascending" : "descending");
    }
  }
});

test("CSV includes every matching row in the chosen order, demo flags, UTF-8, quotes and formula protection", () => {
  const input = sortEvidence(studies, "Year", "desc");
  input[0] = { ...input[0], Title: '  =SUM(1,2)', Mock: true };
  input[1] = { ...input[1], Title: 'Évidence "quoted"\nsecond line' };
  const csv = studiesCsv(input);
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  assert.match(csv, /"'  =SUM\(1,2\)"/);
  assert.ok(csv.includes('"Évidence ""quoted""\nsecond line"'));
  assert.ok(csv.indexOf('"b",') < csv.indexOf('"c",'));
  assert.ok(csv.indexOf('"c",') < csv.indexOf('"a",'));
  assert.match(csv, /"Yes"/);
});

test("the table shows one friendly empty state with a Clear filters button", () => {
  const html = renderToStaticMarkup(createElement(EvidenceRecords, { studies: [], view: DEFAULT_VIEW, onChange() {}, onClear() {} }));
  assert.match(html, /No studies match\./);
  assert.equal((html.match(/>Clear filters</g) ?? []).length, 1);
  assert.doesNotMatch(html, /Page 1 of/);
});

test("publication metadata and source excerpts survive normalization without publishing internal reviewer notes", () => {
  const raw = JSON.parse(readFileSync(new URL("./fixtures/provided-irrigation-study.json", import.meta.url), "utf8"));
  const study = normalizeStudies([raw])[0];
  assert.equal(study.Details.authors.length, 3);
  assert.equal(study.Details.extractedAt, "2026-10-07");
  assert.ok(study.Details.classifications.some(item => item.kind === "Impact domain" && item.assessmentBasis === "perceived" && item.provenance.length));
  assert.doesNotMatch(JSON.stringify(study.Details), /internal_note|for_reviewer|reviewer_brief/);
});

test("data dates come from extraction metadata and distinguish real from simulated records", () => {
  const real = { ...studies[0], Details: { ...studies[0].Details, extractedAt: "2026-10-07" } };
  const demo = { ...studies[1], Mock: true, Year: "2099", Details: { ...studies[1].Details, extractedAt: "2026-11-03" } };
  const summary = datasetSummary([real, demo]);
  assert.equal(summary.latestExtraction, "2026-11-03");
  assert.equal(summary.latestRealExtraction, "2026-10-07");
  assert.equal(summary.real, 1);
  assert.equal(summary.demo, 1);
  assert.equal(datasetSummary([]).latestExtraction, "");
});
