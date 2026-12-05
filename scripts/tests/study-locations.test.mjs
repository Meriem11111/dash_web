import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader();
const { normalizeLocations, getStudyPins } = load("lib/studyLocations");
const { normalizeStudies } = load("lib/normalizeStudies");
const { addDemoLocations } = load("lib/demoStudyLocations");
const { getStudies } = load("lib/getStudies");
const { programs } = load("lib/programs");
const { scopeStudies } = load("lib/studyScope");
const record = (id, geolocation) => ({ deterministic: { item_uuid: id, country: ["Kenya"] }, probabilistic: { geolocation } });
const StudyMapCard = load("components/StudyMapCard").default;

test("missing, blank and invalid coordinates never create a pin; zero is a valid coordinate", () => {
  for (const lat of [null, undefined, "", " ", false, true, NaN, Infinity, 91, -91, "not a coordinate"]) {
    assert.deepEqual(normalizeLocations({ lat, lon: 36 }, ["Kenya"]), []);
  }
  for (const lon of [null, "", false, 181, -181, Infinity]) {
    assert.deepEqual(normalizeLocations({ lat: 0, lon }, ["Kenya"]), []);
  }
  const [site] = normalizeLocations({ lat: "0", lon: "0" }, ["Kenya"]);
  assert.equal(site.lat, 0);
  assert.equal(site.lon, 0);
  assert.equal(site.precision, "unspecified");
  assert.equal(normalizeLocations({ lat: -0.3, lng: 36.08 }, ["Kenya"])[0].lon, 36.08);
});

test("single coordinates and multiple locations preserve precision, sources and country ownership", () => {
  const single = normalizeStudies([record("single", { lat: "-0.3", lon: "36.08", precision: "approximate", geocoder: "Reviewed gazetteer" })])[0];
  assert.equal(single.Locations.length, 1);
  assert.equal(single.Locations[0].country, "Kenya");
  assert.equal(single.Locations[0].source, "Reviewed gazetteer");
  const multi = normalizeStudies([record("multi", { locations: [
    { name: "Site A", country: "Kenya", lat: 0, lon: 36, precision: "exact" },
    { name: "Site B", country: "Uganda", lat: 0, lon: 33, precision: "approximate" },
    { name: "Broken", lat: null, lon: 33 },
  ] })])[0];
  assert.deepEqual(multi.Locations.map(site => [site.name, site.country, site.precision]), [["Site A", "Kenya", "exact"], ["Site B", "Uganda", "approximate"]]);
  assert.equal(normalizeLocations({ locations: [{ lat: null, lon: 5 }], lat: 1, lon: 2 }, []).length, 1);
  assert.equal(normalizeLocations({ lat: 1, lon: 2 }, ["Kenya", "Uganda"])[0].country, "");
});

test("duplicate publications merge sites without duplicating pins or losing mock labels", () => {
  const siteA = { name: "A", lat: 1, lon: 36 };
  const studies = normalizeStudies([
    record("same", { locations: [siteA] }),
    record("same", { locations: [{ ...siteA, mock: true }, { name: "B", lat: 2, lon: 37 }] }),
  ]);
  assert.equal(studies.length, 1);
  assert.equal(studies[0].Locations.length, 2);
  assert.equal(studies[0].Locations[0].mock, true);
});

test("local mock enrichment is deterministic, does not mutate input and never geolocates real research", () => {
  const real = JSON.parse(readFileSync(new URL("./fixtures/provided-irrigation-study.json", import.meta.url), "utf8"));
  const demo = { ...record("demo", { lat: null, lon: null }), extracted_by: "mock-data" };
  const supplied = { ...record("supplied", { lat: 1, lon: 2 }), extracted_by: "mock-data" };
  const input = [real, demo, supplied];
  const before = structuredClone(input);
  const output = addDemoLocations(input);
  assert.deepEqual(input, before);
  assert.equal(output[0], real);
  assert.equal(output[2], supplied);
  assert.deepEqual(addDemoLocations(input), output);
  const normalized = normalizeStudies(output);
  assert.equal(normalized[0].Locations.length, 0);
  assert.equal(normalized[1].Locations.length, 2);
  assert.ok(normalized[1].Locations.every(site => site.mock && site.precision === "approximate"));
});

test("each study gets one pin in latitude/longitude order, even with several sites or overlapping coordinates", () => {
  const studies = normalizeStudies([
    record("a", { locations: [{ lat: -0.3, lon: 36.08 }, { lat: -1.52, lon: 37.26 }] }),
    record("b", { lat: -0.3, lon: 36.08 }),
  ]);
  const pins = getStudyPins(studies);
  assert.equal(pins.length, 2);
  assert.deepEqual(pins.map(pin => pin.position), [[-0.3, 36.08], [-0.3, 36.08]]);
  assert.deepEqual(getStudyPins([studies[0], studies[0]]).map(pin => pin.id), ["a"]);
});

test("the pin layer skips missing, non-numeric and out-of-range coordinates without crashing", () => {
  const base = normalizeStudies([record("base", {})])[0];
  for (const Locations of [undefined, null, [], [null], [{ lat: null, lon: 36 }], [{ lat: "bad", lon: 36 }], [{ lat: "0", lon: 36 }], [{ lat: NaN, lon: 36 }], [{ lat: 1, lon: Infinity }], [{ lat: 91, lon: 36 }], [{ lat: 1, lon: -181 }]]) {
    assert.deepEqual(getStudyPins([{ ...base, Locations }]), []);
  }
  const [pin] = getStudyPins([{ ...base, Locations: [null, { lat: 0, lon: 0 }] }]);
  assert.deepEqual(pin.position, [0, 0]);
});

test("pins use only the supplied dashboard studies, without adding country or topic filters", () => {
  const studies = normalizeStudies([
    record("a", { lat: -0.3, lon: 36.08 }),
    record("b", { lat: -0.31, lon: 36.09 }),
  ]);
  assert.deepEqual(getStudyPins([studies[0]]).map(pin => pin.id), ["a"]);
  assert.deepEqual(getStudyPins([]), []);
});

test("real release uses supplied coordinates only and retains studies without pins", async () => {
  const studies = await getStudies();
  assert.equal(studies.length, 351);
  assert.ok(studies.every(study => Array.isArray(study.Locations) && !study.Mock));
  const pins = getStudyPins(studies);
  assert.equal(pins.length, 1);
  assert.ok(pins.every(pin => !pin.mock));
  for (const program of programs) {
    assert.ok(scopeStudies(studies, program).length > 0);
  }
});

test("the study card shows research metadata and links demo records to their collections", () => {
  const study = normalizeStudies([{ ...record("demo-card", { lat: 1, lon: 36 }), extracted_by: "mock-data" }])[0];
  Object.assign(study, { Title: "[Demo] Water efficiency study", Year: "2026", Scale: "plot-herd", Principles: ["Efficiency"], Domains: ["Environmental"], Url: "https://cgspace.cgiar.org/collections/example" });
  const [pin] = getStudyPins([study]);
  const html = renderToStaticMarkup(createElement(StudyMapCard, { study, pin, nearby: [pin], onSelect() {}, onClose() {} }));
  for (const text of ["Water efficiency study", "Kenya", "2026", "plot / herd", "Efficiency", "Environmental", "Demo record", "View program collection"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Read publication/);
});

test("the card safely handles missing metadata and never renders an unsafe source link", () => {
  const study = normalizeStudies([record("card", { lat: 1, lon: 36 })])[0];
  study.Url = "javascript:alert(1)";
  const [pin] = getStudyPins([study]);
  const html = renderToStaticMarkup(createElement(StudyMapCard, { study, pin, nearby: [pin], onSelect() {}, onClose() {} }));
  assert.match(html, /Publication link unavailable/);
  assert.match(html, /Not classified/);
  assert.doesNotMatch(html, /href=|javascript:/);
});

test("co-located studies have navigation and can all be reached without moving their pins", () => {
  const studies = normalizeStudies([record("one", { lat: 1, lon: 36 }), record("two", { lat: 1, lon: 36 })]);
  const pins = getStudyPins(studies);
  const html = renderToStaticMarkup(createElement(StudyMapCard, { study: studies[0], pin: pins[0], nearby: pins, onSelect() {}, onClose() {} }));
  assert.match(html, /1 of 2 at this location/);
  assert.match(html, /aria-label="Previous study at this location" disabled/);
  assert.doesNotMatch(html, /aria-label="Next study at this location" disabled/);
});
