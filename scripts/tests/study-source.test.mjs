import assert from "node:assert/strict";
import test from "node:test";
import { createSourceLoader } from "./load-source.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { fetchSupabaseStudyRecords } = createSourceLoader()("lib/supabaseStudySource");
const config = { url: "https://project.example", key: "sb_secret_test_only", table: "studies" };
const row = id => ({ id, record: { deterministic: { item_uuid: id, title: `Study ${id}` } } });

for (const [name, probabilistic] of [
  ["omitted classification section", undefined],
  ["null classification section", null],
  ["empty fields", { scale: null, is_technological_innovation: null, agroecological_principles: null, impact_domains: null, geolocation: null }],
  ["incomplete list entries", { scale: {}, agroecological_principles: [null, {}, { code: null }], impact_domains: [null, {}], geolocation: { subnational_extracted_from_text: [null, {}, { name: null }], provenance: [null, {}] } }],
  ["incorrect optional field types", { scale: [], agroecological_principles: {}, impact_domains: "", geolocation: { locations: [null, {}], subnational_extracted_from_text: {}, provenance: {} } }],
]) {
  test(`${name}: sparse records render, filter, sort and export without errors`, () => {
    const load = createSourceLoader();
    const studies = load("lib/normalizeStudies").normalizeStudies([{
      schema_version: 2, deterministic: { item_uuid: "sparse", title: null, abstract: null, authors: null, affiliations: null, country: null, collections: null, issued: null }, probabilistic,
    }]);
    const [study] = studies;
    assert.equal(study.id, "sparse");
    assert.equal(study.Title, "Untitled study");
    assert.equal(study.Scale, "Unspecified");
    for (const key of ["Countries", "Regions", "Principles", "Domains", "Collections", "Locations"]) assert.deepEqual(study[key], []);
    assert.deepEqual(study.Details.classifications, []);
    assert.deepEqual(study.Details.places, []);
    const { DEFAULT_VIEW, matchesEvidence, evidenceFacets, sortEvidence, studiesCsv } = load("lib/evidenceView");
    assert.equal(matchesEvidence(study, DEFAULT_VIEW), true);
    assert.equal(matchesEvidence(study, { ...DEFAULT_VIEW, q: "no such title" }), false);
    assert.deepEqual(evidenceFacets(studies, DEFAULT_VIEW, "country"), { All: 1 });
    assert.deepEqual(sortEvidence(studies, "Year", "desc"), studies);
    assert.deepEqual(load("lib/studyLocations").getStudyPins(studies), []);
    assert.equal(load("lib/datasetSummary").datasetSummary(studies).withoutCountry, 1);
    const render = (name, props) => renderToStaticMarkup(createElement(load(name).default, props));
    const drawer = render("components/StudyPreviewDrawer", { study, onClose() {} });
    assert.match(drawer, /Untitled study/);
    assert.match(drawer, /<dt>Abstract<\/dt><dd>Not supplied/);
    assert.match(drawer, /No named places were supplied/);
    assert.match(drawer, /Classification details were not supplied/);
    const table = render("components/EvidenceRecords", { studies, view: DEFAULT_VIEW, onChange() {}, onClear() {} });
    assert.match(table, /Untitled study/);
    const flow = render("components/EvidenceFlow", { studies, colorLabels: [], selected: { country: "All", principle: "All", domain: "All" } });
    assert.match(flow, /No country/);
    assert.match(flow, /No principle/);
    assert.match(flow, /No domain/);
    assert.doesNotMatch(drawer + table + flow + studiesCsv(studies), /undefined|NaN|\[object Object\]/);
  });
}

test("partial classifications retain their labels without requiring confidence, quotes or positions", () => {
  const load = createSourceLoader();
  const [study] = load("lib/normalizeStudies").normalizeStudies([{
    deterministic: { handle: "123/partial", authors: [null, "", {}, "Researcher"], abstract: {} },
    probabilistic: {
      is_technological_innovation: { value: false },
      agroecological_principles: [null, { code: "Diversity", provenance: [null, { quote: "A source sentence." }, {}] }],
      impact_domains: [null, { code: "Environment", direction: null, assessment_basis: null }],
    },
  }]);
  assert.equal(study.id, "123/partial");
  assert.equal(study.Innovation, "false");
  assert.deepEqual(study.Principles, ["Diversity"]);
  assert.deepEqual(study.Domains, ["Environment"]);
  assert.deepEqual(study.Details.authors, ["Researcher"]);
  assert.equal(study.Details.abstract, "");
  const principle = study.Details.classifications.find(item => item.kind === "Principle");
  assert.deepEqual(principle.provenance, [{ quote: "A source sentence.", page: null, charStart: null, charEnd: null, match: "" }]);
  const Drawer = load("components/StudyPreviewDrawer").default;
  const html = renderToStaticMarkup(createElement(Drawer, { study, onClose() {} }));
  assert.match(html, /Text position not supplied/);
  assert.match(html, /No supporting quote was supplied/);
  assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/);
});

test("the local release loads all three supplied exports and the correct review groups", async () => {
  const load = createSourceLoader();
  const directory = new URL("../../data/study-records/", import.meta.url);
  const files = ["records_corpus_001.json", "records_corpus_rest.json", "records_goldset.json"];
  assert.deepEqual(readdirSync(directory).filter(name => name.endsWith(".json")).sort(), files);
  const records = files.flatMap(name => JSON.parse(readFileSync(new URL(name, directory), "utf8")));
  assert.deepEqual(await load("lib/studySource").fetchStudyRecords(), records);
  const studies = await load("lib/getStudies").getStudies();
  const summary = load("lib/datasetSummary").datasetSummary(studies);
  assert.equal(summary.total, 351);
  assert.equal(summary.demo, 0);
  assert.deepEqual([summary.gold, summary.modelReviewed, summary.modelUnreviewed], [27, 6, 318]);
  // Vietnam, Laos and Tanzania alias pairs are already normalized by the dashboard.
  assert.equal(summary.countries, 44);
  assert.equal(summary.withoutCountry, 29);
  assert.equal(summary.latestExtraction, "2026-11-27");
  for (const raw of records) {
    const study = studies.find(study => study.id === raw.deterministic.item_uuid);
    const classifications = [raw.probabilistic.is_technological_innovation, raw.probabilistic.scale, ...raw.probabilistic.agroecological_principles, ...raw.probabilistic.impact_domains];
    assert.equal(study.Details.classifications.length, classifications.length);
    for (const [index, original] of classifications.entries()) {
      const normalized = study.Details.classifications[index];
      assert.equal(normalized.direction, original.direction ?? "");
      assert.equal(normalized.assessmentBasis, original.assessment_basis ?? "");
      assert.deepEqual(normalized.provenance, original.provenance.map(source => ({ quote: source.quote.trim(), page: source.page, charStart: source.char_start, charEnd: source.char_end, match: source.match })));
    }
  }
});

test("a record with no country or abstract still exposes its labels, places and quote positions", () => {
  const load = createSourceLoader();
  const raw = JSON.parse(readFileSync(new URL("../../data/study-records/records_corpus_001.json", import.meta.url), "utf8"))[0];
  const [study] = load("lib/normalizeStudies").normalizeStudies([raw]);
  assert.deepEqual(study.Countries, []);
  assert.deepEqual(study.Locations, []);
  assert.equal(study.Details.abstract, "");
  assert.equal(study.Details.places[0].name, "Nairobi, Kenya");
  const Drawer = load("components/StudyPreviewDrawer").default;
  const html = renderToStaticMarkup(createElement(Drawer, { study, onClose() {} }));
  assert.match(html, /Model · not reviewed/);
  assert.match(html, /Text characters 10176–10326/);
  assert.match(html, /Nairobi, Kenya/);
  assert.match(html, /No valid coordinates/);
  assert.match(html, /<dt>Abstract<\/dt><dd>Not supplied/);
  const csv = load("lib/evidenceView").studiesCsv([study]);
  assert.match(csv, /Review status/);
  assert.match(csv, /charStart/);
});

test("review status uses extractor origin and the explicit review suffix, independently of confidence", () => {
  const { studyReview } = createSourceLoader()("lib/studyReview");
  assert.equal(studyReview("gold set: hand-labelled, verdict and labels reviewed by the supervisor").status, "gold");
  assert.equal(studyReview("model Qwen3-30B, reviewed by the supervisor").status, "model-reviewed");
  assert.equal(studyReview("model Qwen3-30B").status, "model-unreviewed");
  assert.equal(studyReview("model Qwen3-30B, not reviewed by the supervisor yet").status, "model-unreviewed");
  assert.equal(studyReview().status, "unknown");
});

test("database pages are unwrapped and fully loaded even when the API returns fewer rows than requested", async () => {
  const calls = [];
  const result = await fetchSupabaseStudyRecords(config, async (url, options) => {
    calls.push({ url: new URL(url), options });
    const offset = Number(url.searchParams.get("offset"));
    return Response.json(offset === 0 ? [row("a"), row("b")] : [row("c")], { headers: { "content-range": offset === 0 ? "0-1/3" : "2-2/3" } });
  });
  assert.deepEqual(result.map(record => record.deterministic.item_uuid), ["a", "b", "c"]);
  assert.deepEqual(calls.map(call => call.url.searchParams.get("offset")), ["0", "2"]);
  for (const call of calls) {
    assert.equal(call.url.searchParams.get("order"), "id.asc");
    assert.equal(call.options.cache, "no-store");
    assert.equal(call.options.headers.apikey, config.key);
    assert.ok(!call.url.href.includes(config.key));
  }
});

test("unknown totals continue to an empty page and empty databases are valid", async () => {
  let requests = 0;
  const result = await fetchSupabaseStudyRecords(config, async () => Response.json(requests++ === 0 ? [row("a")] : []));
  assert.equal(result.length, 1);
  assert.equal(requests, 2);
  assert.deepEqual(await fetchSupabaseStudyRecords(config, async () => Response.json([])), []);
});

test("configuration, HTTP errors, malformed rows and repeating pages fail clearly", async () => {
  await assert.rejects(fetchSupabaseStudyRecords({ ...config, key: "" }), /SUPABASE_SECRET_KEY/);
  await assert.rejects(fetchSupabaseStudyRecords({ ...config, table: "bad/table" }), /plain table name/);
  await assert.rejects(fetchSupabaseStudyRecords({ ...config, url: "http://public.example" }), /HTTPS/);
  await assert.rejects(fetchSupabaseStudyRecords(config, async () => new Response("private server details", { status: 401 })), /HTTP 401/);
  await assert.rejects(fetchSupabaseStudyRecords(config, async () => Response.json({ error: "bad response" })), /array/);
  await assert.rejects(fetchSupabaseStudyRecords(config, async () => Response.json([{ id: "a", record: null }])), /JSON object/);
  await assert.rejects(fetchSupabaseStudyRecords(config, async () => Response.json([row("same")])), /duplicate rows/);
});

test("the source switch uses only database records and never adds local mock pins", async () => {
  const original = process.env.STUDY_DATA_SOURCE;
  let databaseCalls = 0;
  const load = createSourceLoader(new Map([["lib/supabaseStudySource", {
    fetchSupabaseStudyRecords: async () => { databaseCalls++; return [{ ...row("real").record, probabilistic: { geolocation: { lat: 1, lon: 2 } } }]; },
  }]]));
  try {
    process.env.STUDY_DATA_SOURCE = "supabase";
    const studies = await load("lib/getStudies").getStudies();
    assert.equal(databaseCalls, 1);
    assert.equal(studies.length, 1);
    assert.equal(studies[0].Mock, false);
    assert.equal(studies[0].Locations[0].mock, false);
    process.env.STUDY_DATA_SOURCE = "typo";
    await assert.rejects(load("lib/studySource").fetchStudyRecords(), /Unknown STUDY_DATA_SOURCE/);
  } finally {
    if (original === undefined) delete process.env.STUDY_DATA_SOURCE;
    else process.env.STUDY_DATA_SOURCE = original;
  }
});
