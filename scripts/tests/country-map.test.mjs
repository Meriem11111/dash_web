import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader();
const { prepareMapFeatures, createMapCountryLabels, mapCountryName, mapCountryIso2, unmatchedMapCountries } = load("lib/mapCountries");
const { createCountryLabelIconCache, isCountryLabelVisible } = load("lib/mapLabels");
const { countryGeometryBounds } = load("lib/mapGeometry");
const readJson = name => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), "utf8"));
const world = readJson("world");
const morocco = readJson("map-morocco");
const polygons = feature => feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;

test("filter changes reuse static label icons and count labels invalidate only when their count changes", () => {
  const creations = [];
  const icon = createCountryLabelIconCache((name, count) => {
    const value = { name, count };
    creations.push(value);
    return value;
  });
  const staticKenya = icon("Kenya");
  const selectedKenya = icon("Kenya", 1);
  assert.equal(icon("Kenya"), staticKenya);
  assert.equal(icon("Kenya", 1), selectedKenya);
  assert.notEqual(icon("Kenya", 0), selectedKenya);
  assert.equal(icon("Kenya", 0).count, 0);
  assert.equal(icon("Kenya"), staticKenya);
  const before = creations.length;
  const features = prepareMapFeatures(world, morocco);
  for (let filter = 0; filter < 4; filter++) for (const feature of features) icon(mapCountryName(feature));
  assert.equal(creations.length - before, features.length - 1);
});

test("label viewport checks include edges, pans and date-line crossings without excluding world shapes", () => {
  const africa = { south: -40, west: -20, north: 40, east: 55 };
  assert.ok(isCountryLabelVisible({ lat: 0, lng: 37 }, africa));
  assert.ok(isCountryLabelVisible({ lat: -40, lng: 55 }, africa));
  assert.ok(!isCountryLabelVisible({ lat: 0, lng: 130 }, africa));
  assert.ok(!isCountryLabelVisible({ lat: 41, lng: 37 }, africa));
  for (const east of [190, -170]) {
    const pacific = { south: -30, west: 170, north: 30, east };
    assert.ok(isCountryLabelVisible({ lat: 0, lng: -175 }, pacific));
    assert.ok(isCountryLabelVisible({ lat: 0, lng: 175 }, pacific));
    assert.ok(!isCountryLabelVisible({ lat: 0, lng: 0 }, pacific));
  }
  assert.ok(isCountryLabelVisible({ lat: 0, lng: -175 }, { south: -90, west: -200, north: 90, east: 200 }));
  assert.equal(prepareMapFeatures(world, morocco).length, new Set(prepareMapFeatures(world, morocco).map(mapCountryName)).size);
});

test("cached bounds include every polygon, island and territory without changing any coordinates", () => {
  const before = structuredClone(world);
  for (const feature of prepareMapFeatures(world, morocco)) {
    const points = polygons(feature).flat(2);
    const west = points.reduce((min, point) => Math.min(min, point[0]), Infinity);
    const east = points.reduce((max, point) => Math.max(max, point[0]), -Infinity);
    const south = points.reduce((min, point) => Math.min(min, point[1]), Infinity);
    const north = points.reduce((max, point) => Math.max(max, point[1]), -Infinity);
    assert.deepEqual(countryGeometryBounds(feature), [[south, west], [north, east]], mapCountryName(feature));
  }
  assert.deepEqual(world, before);
  assert.deepEqual(countryGeometryBounds({ type: "Feature", properties: {}, geometry: { type: "GeometryCollection", geometries: [
    { type: "Point", coordinates: [179, -12] }, { type: "LineString", coordinates: [[-179, 20], [15, 5]] },
  ] } }), [[-12, -179], [20, 179]]);
});

test("country label keys are unique across the complete display map, including at label zoom levels", () => {
  const features = prepareMapFeatures(world, morocco);
  // CountryMap's centers and Marker keys use these exact identities when zoomed in.
  const keys = features.map(mapCountryName);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(keys.filter(name => name === "Australia").length, 1);
});

test("the label renderer's inputs have unique stable IDs even for unmerged Australia source features", () => {
  const centerOf = feature => feature.properties.name;
  for (const input of [world.features, prepareMapFeatures(world, morocco)]) {
    const labels = createMapCountryLabels(input, centerOf);
    assert.equal(new Set(labels.map(label => label.id)).size, labels.length);
    assert.equal(labels.filter(label => label.name === "Australia").length, 1);
    const byName = values => Object.fromEntries(values.map(({ name, id }) => [name, id]));
    assert.deepEqual(byName(createMapCountryLabels([...input].reverse(), centerOf)), byName(labels));
    assert.equal(labels.find(label => label.name === "Australia").id, "country-label:Australia");
  }
});

test("Australia retains all mainland and offshore polygons in one selectable display feature", () => {
  const source = world.features.filter(feature => mapCountryName(feature) === "Australia");
  assert.ok(source.length > 1, "exercise the source geometry that caused duplicate keys");
  const australia = prepareMapFeatures(world, morocco).find(feature => mapCountryName(feature) === "Australia");
  assert.equal(australia.geometry.type, "MultiPolygon");
  assert.deepEqual(australia.geometry.coordinates, source.flatMap(polygons));
  assert.equal(mapCountryIso2(australia), "AU");
});

test("display grouping is deterministic, preserves country coverage and never mutates source geography", () => {
  const beforeWorld = structuredClone(world);
  const beforeMorocco = structuredClone(morocco);
  const features = prepareMapFeatures(world, morocco);
  assert.deepEqual(prepareMapFeatures(world, morocco), features);
  assert.deepEqual(world, beforeWorld);
  assert.deepEqual(morocco, beforeMorocco);
  assert.deepEqual(new Set(features.map(mapCountryName)), new Set(world.features.map(mapCountryName)));
  assert.equal(features.find(feature => mapCountryIso2(feature) === "MA"), morocco);
  assert.ok(!features.some(feature => mapCountryIso2(feature) === "EH"));
});

test("current studies still match display shapes and genuinely unmatched countries remain visible to diagnostics", async t => {
  const studies = await load("lib/getStudies").getStudies();
  const counts = {};
  for (const study of studies) for (const country of study.Countries) counts[country] = (counts[country] ?? 0) + 1;
  const features = prepareMapFeatures(world, morocco);
  assert.deepEqual(unmatchedMapCountries(counts, features), []);
  assert.deepEqual(unmatchedMapCountries({ ...counts, "Unknown country": 1 }, features), ["Unknown country"]);
  t.diagnostic(`${studies.length} studies; ${Object.keys(counts).length} country identities; no unmatched countries.`);
});
