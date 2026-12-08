import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader();
const { countryLabelAnchors, layoutCountryLabels, isCountryLabelVisible } = load("lib/mapLabels");
const { prepareMapFeatures, createMapCountryLabels, mapCountryName, mapCountryIso2 } = load("lib/mapCountries");
const { countryGeometryBounds } = load("lib/mapGeometry");
const world = JSON.parse(readFileSync(new URL("../../data/world.json", import.meta.url), "utf8"));
const morocco = JSON.parse(readFileSync(new URL("../../data/map-morocco.json", import.meta.url), "utf8"));
const features = prepareMapFeatures(world, morocco);
const byName = new Map(features.map(f => [mapCountryName(f), f]));
const anchorsByFeature = new Map(features.map(f => [f, countryLabelAnchors(f)]));
const labels = createMapCountryLabels(features, f => anchorsByFeature.get(f));
const polygon = rings => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: rings } });

function insideRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > point.lat) !== (b[1] > point.lat) && point.lng < (b[0] - a[0]) * (point.lat - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
const inPolygon = (point, rings) => insideRing(point, rings[0]) && !rings.slice(1).some(r => insideRing(point, r));
const polygons = f => f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
// Bounding-box rejection keeps the independent foreign-country check inexpensive.
const polygonIndex = features.flatMap(f => polygons(f).map(rings => ({
  name: mapCountryName(f), rings,
  west: Math.min(...rings[0].map(p => p[0])), east: Math.max(...rings[0].map(p => p[0])),
  south: Math.min(...rings[0].map(p => p[1])), north: Math.max(...rings[0].map(p => p[1])),
})));

test("every source feature and displayed country has interior anchors for every polygon", t => {
  const before = JSON.stringify([world, morocco, features]);
  const failed = [];
  let components = 0;
  for (const [kind, input] of [["source", world.features], ["display", features]]) {
    for (const feature of input) {
      const name = mapCountryName(feature);
      const anchors = anchorsByFeature.get(feature) ?? countryLabelAnchors(feature);
      const rings = polygons(feature);
      try {
        assert.equal(anchors.length, rings.length, `${name}: one anchor per polygon`);
        assert.ok(anchors.length && anchors.every(p => Number.isFinite(p.lat) && Number.isFinite(p.lng)));
        for (const p of anchors) assert.ok(rings.some(r => inPolygon(p, r)), `${name}: anchor must be on its own land, outside holes`);
        for (const r of rings) assert.ok(anchors.some(p => inPolygon(p, r)), `${name}: every island/territory polygon has an anchor`);
        if (kind === "display") for (const p of anchors) {
          const foreign = polygonIndex.find(r => r.name !== name && p.lng >= r.west && p.lng <= r.east
            && p.lat >= r.south && p.lat <= r.north && inPolygon(p, r.rings));
          assert.ok(!foreign, `${name}: anchor must not lie inside ${foreign?.name}`);
        }
        assert.ok(anchors.every((p, i) => i === 0 || anchors[i - 1].area >= p.area));
      } catch (error) { failed.push(`${kind}: ${error.message}`); }
      if (kind === "display") components += rings.length;
    }
  }
  assert.equal(JSON.stringify([world, morocco, features]), before);
  t.diagnostic(`${world.features.length} source features; ${features.length} country/territory identities; ${components} display polygons; failures: ${failed.length}.`);
  assert.deepEqual(failed, []);
});

test("every label identity and all its polygons correspond to the existing country shapes", () => {
  assert.equal(labels.length, features.length);
  assert.equal(new Set(labels.map(l => l.id)).size, features.length);
  assert.deepEqual(new Set(labels.map(l => l.name)), new Set(world.features.map(mapCountryName)));
  for (const feature of features) {
    const name = mapCountryName(feature), label = labels.find(l => l.name === name);
    assert.equal(label.id, `country-label:${name}`);
    assert.equal(label.center, anchorsByFeature.get(feature), `${name}: label uses its own feature's anchors`);
    // Preserve the existing Morocco display boundary and country classification.
    const source = mapCountryIso2(feature) === "MA" ? [morocco]
      : world.features.filter(f => mapCountryName(f) === name);
    assert.deepEqual(polygons(feature), source.flatMap(polygons), `${name}: no lost, swapped or foreign polygons`);
  }
});

test("all islands/overseas components are selectable as in-view anchors after panning", t => {
  let checked = 0;
  for (const { name, center: anchors } of labels) for (const anchor of anchors) {
    const view = { south: anchor.lat - 0.000001, north: anchor.lat + 0.000001,
      west: anchor.lng - 0.000001, east: anchor.lng + 0.000001 };
    const visible = anchors.find(p => isCountryLabelVisible(p, view, false));
    assert.ok(visible && polygons(byName.get(name)).some(r => inPolygon(visible, r)), name);
    checked++;
  }
  t.diagnostic(`${checked} polygon-specific pan views validated without hardcoded coordinates.`);
});

test("all countries retain selected-label priority across zooms; regional layouts do not overlap or move anchors", t => {
  const regions = JSON.parse(readFileSync(new URL("../../data/map-regions.json", import.meta.url), "utf8"));
  const candidates = labels.map(l => ({ ...l, center: l.center[0] }));
  const measure = () => ({ width: 114, height: 54 });
  const project = zoom => p => ({ x: p.lng / 360 * 256 * 2 ** zoom,
    y: -Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, p.lat)) * Math.PI / 360)) / (2 * Math.PI) * 256 * 2 ** zoom });
  for (const zoom of [2, 4.5, 6, 10]) for (const { name } of candidates) {
    const visible = layoutCountryLabels(candidates, name, project(zoom), measure);
    assert.equal(visible[0].name, name, `${name}: selection must survive collisions at zoom ${zoom}`);
  }
  let layouts = 0;
  for (const [region, codes] of [["All", null], ...Object.entries(regions)]) {
    const input = codes ? features.filter(f => codes.split(" ").includes(mapCountryIso2(f))) : features;
    const bounds = input.map(countryGeometryBounds);
    const view = { south: Math.min(...bounds.map(b => b[0][0])), west: Math.min(...bounds.map(b => b[0][1])),
      north: Math.max(...bounds.map(b => b[1][0])), east: Math.max(...bounds.map(b => b[1][1])) };
    const inView = labels.flatMap(l => {
      const center = l.center.find(p => isCountryLabelVisible(p, view, false));
      return center ? [{ ...l, center }] : [];
    });
    for (const zoom of [2, 4.5, 6, 10]) {
      const visible = layoutCountryLabels(inView, "All", project(zoom), measure);
      assert.equal(new Set(visible.map(l => l.name)).size, visible.length);
      for (const label of visible) assert.ok(labels.find(l => l.id === label.id).center.includes(label.center));
      for (let i = 0; i < visible.length; i++) for (let j = i + 1; j < visible.length; j++) {
        const a = project(zoom)(visible[i].center), b = project(zoom)(visible[j].center);
        assert.ok(Math.abs(a.x - b.x) >= 114 || Math.abs(a.y - b.y) >= 54, `${region}: overlapping labels`);
      }
      layouts++;
    }
  }
  t.diagnostic(`${features.length} selected countries at four zooms; ${layouts} region/zoom layouts checked.`);
});

test("Portugal, Spain, Netherlands and USA use mainland land anchors instead of the combined overseas bounding box", () => {
  const ranges = {
    Portugal: [-10, -6, 36, 43], Spain: [-10, 4, 35, 45], Netherlands: [3, 8, 50, 54],
    "United States of America": [-130, -60, 24, 51],
  };
  for (const [name, [west, east, south, north]] of Object.entries(ranges)) {
    const feature = byName.get(name);
    const anchor = countryLabelAnchors(feature)[0];
    assert.ok(anchor.lng > west && anchor.lng < east && anchor.lat > south && anchor.lat < north, name);
    const [[s, w], [n, e]] = countryGeometryBounds(feature);
    const old = { lat: (s + n) / 2, lng: (w + e) / 2 };
    assert.ok(!polygons(feature).some(rings => inPolygon(old, rings)), `${name} exercises the deployed off-land midpoint bug`);
  }
});

test("islands and overseas territories have valid fallback anchors without creating duplicate country labels", () => {
  const anchors = countryLabelAnchors(byName.get("France"));
  assert.ok(anchors[0].lat > 40 && anchors[0].lng > -6);
  const southAmerica = { south: -5, west: -60, north: 10, east: -45 };
  const fallback = anchors.find(p => isCountryLabelVisible(p, southAmerica));
  assert.ok(fallback && fallback.lng < -45 && fallback.lat < 10);
  const portugal = countryLabelAnchors(byName.get("Portugal"));
  assert.ok(portugal.length > 1 && portugal.some(p => p.lng < -20));
  const fiji = countryLabelAnchors(byName.get("Fiji"));
  const westernDateLine = { south: -22, north: -10, west: -190, east: -166 };
  const visibleFiji = fiji.find(p => isCountryLabelVisible(p, westernDateLine, false));
  assert.ok(visibleFiji && visibleFiji.lng < -166, "choose a polygon in the rendered world copy, not a wrapped offscreen anchor");
});

test("concave land and holes cannot put labels into adjoining water or a neighbouring territory", () => {
  const lShape = polygon([[[0, 0], [9, 0], [9, 2], [2, 2], [2, 9], [0, 9], [0, 0]]]);
  const donut = polygon([[[0, 0], [8, 0], [8, 8], [0, 8], [0, 0]], [[2, 2], [2, 6], [6, 6], [6, 2], [2, 2]]]);
  for (const feature of [lShape, donut]) {
    const p = countryLabelAnchors(feature)[0];
    assert.ok(inPolygon(p, feature.geometry.coordinates));
  }
});

test("date-line components remain local and polar enlargement does not rank Alaska over the contiguous USA", () => {
  const crossing = polygon([[[179, 10], [-179, 10], [-179, 12], [179, 12], [179, 10]]]);
  const anchor = countryLabelAnchors(crossing)[0];
  assert.ok(Math.abs(anchor.lng) > 179 && anchor.lat > 10 && anchor.lat < 12);
  assert.ok(countryLabelAnchors(byName.get("United States of America"))[0].lat < 51);
});

test("zoom-aware collision suppression prioritizes selected labels, is deterministic and never moves anchors", () => {
  const candidates = [
    { id: "a", name: "Large", center: { lat: 0, lng: 0, area: 100 } },
    { id: "b", name: "Small", center: { lat: 0, lng: 1, area: 1 } },
    { id: "c", name: "Remote", center: { lat: 20, lng: 30, area: 10 } },
  ];
  const measure = () => ({ width: 80, height: 28 });
  const project = p => ({ x: p.lng * 10, y: p.lat * 10 });
  const ordinary = layoutCountryLabels(candidates, "All", project, measure);
  assert.deepEqual(ordinary.map(p => p.id), ["a", "c"]);
  const selected = layoutCountryLabels(candidates, "Small", project, measure);
  assert.deepEqual(selected.map(p => p.id), ["b", "c"]);
  assert.deepEqual(layoutCountryLabels([...candidates].reverse(), "Small", project, measure), selected);
  assert.equal(layoutCountryLabels(candidates, "All", p => ({ x: p.lng * 100, y: p.lat * 100 }), measure).length, 3);
  assert.ok(selected.every(p => candidates.includes(p)));
});
