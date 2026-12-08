import type { Feature, Geometry, Position } from "geojson";

/** Keep static icons stable; retain only the latest count icon for each country. */
export function createCountryLabelIconCache<Icon>(create: (name: string, count?: number) => Icon) {
  const plain = new Map<string, Icon>();
  const counted = new Map<string, { count: number; icon: Icon }>();
  return (name: string, count?: number): Icon => {
    if (count === undefined) {
      if (!plain.has(name)) plain.set(name, create(name));
      return plain.get(name)!;
    }
    const cached = counted.get(name);
    if (cached?.count === count) return cached.icon;
    const icon = create(name, count);
    counted.set(name, { count, icon });
    return icon;
  };
}

export type LabelViewport = { south: number; west: number; north: number; east: number };

/** Wrapped-map support is optional; the dashboard's GeoJSON draws only its original world copy. */
export function isCountryLabelVisible(center: { lat: number; lng: number }, bounds: LabelViewport, wrapLongitude = true): boolean {
  if (center.lat < bounds.south || center.lat > bounds.north) return false;
  if (!wrapLongitude) return center.lng >= bounds.west && center.lng <= bounds.east;
  const span = bounds.east - bounds.west;
  if (span >= 360) return true;
  const width = ((span % 360) + 360) % 360;
  const offset = (((center.lng - bounds.west) % 360) + 360) % 360;
  return offset <= width;
}
export type CountryLabelAnchor = { lat: number; lng: number; area: number };
type Point = { x: number; y: number };
const radians = Math.PI / 180;

function projectedRing(ring: Position[], reference?: number): Point[] {
  // Preserve polar world-spanning edges; unwrap ordinary date-line crossings.
  const polar = ring.some(p => p[1] < -85) && Math.max(...ring.map(p => p[0])) - Math.min(...ring.map(p => p[0])) > 300;
  let previous = reference ?? ring[0][0];
  return ring.map(([lng, lat]) => {
    const x = polar ? lng : lng + 360 * Math.round((previous - lng) / 360);
    previous = x;
    const limited = Math.max(-85.05112878, Math.min(85.05112878, lat));
    return { x, y: Math.log(Math.tan(Math.PI / 4 + limited * radians / 2)) / radians };
  });
}

function insideRing(p: Point, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function clearance(p: Point, rings: Point[][]): number {
  if (!insideRing(p, rings[0]) || rings.slice(1).some(ring => insideRing(p, ring))) return -1;
  let distance = Infinity;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], dx = b.x - a.x, dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
    distance = Math.min(distance, (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2);
  }
  return distance;
}

function interiorAnchor(polygon: Position[][]): CountryLabelAnchor | undefined {
  if (!polygon[0] || polygon[0].length < 4) return;
  const outer = projectedRing(polygon[0]);
  const west = Math.min(...outer.map(p => p.x)), east = Math.max(...outer.map(p => p.x));
  const south = Math.min(...outer.map(p => p.y)), north = Math.max(...outer.map(p => p.y));
  if (west === east || south === north) return;
  const rings = [outer, ...polygon.slice(1).map(r => projectedRing(r, (west + east) / 2))];
  const candidates: Point[] = [{ x: (west + east) / 2, y: (south + north) / 2 }];
  // A fixed set of scanlines gives interior candidates even for concavities/holes,
  // without an iterative geometry search on every pan or zoom.
  for (const fraction of [0.5, 0.25, 0.75, 0.375, 0.625, 0.125, 0.875]) {
    const y = south + (north - south) * fraction;
    const intersections: number[] = [];
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a.y > y) !== (b.y > y)) intersections.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
    }
    intersections.sort((a, b) => a - b);
    let widest = 0, x: number | undefined;
    for (let i = 0; i + 1 < intersections.length; i += 2) {
      const width = intersections[i + 1] - intersections[i];
      if (width > widest) { widest = width; x = (intersections[i] + intersections[i + 1]) / 2; }
    }
    if (x !== undefined) candidates.push({ x, y });
  }
  let best: Point | undefined, score = 0;
  for (const p of candidates) {
    const distance = clearance(p, rings);
    if (distance > score) { score = distance; best = p; }
  }
  if (!best) return;
  // Spherical area ranks land components without Mercator's polar enlargement.
  const ringArea = (ring: Point[]) => {
    let sum = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      sum += (ring[i].x - ring[j].x) * (Math.tanh(ring[i].y * radians) + Math.tanh(ring[j].y * radians));
    }
    return Math.abs(sum);
  };
  const area = Math.max(0, ringArea(outer) - rings.slice(1).reduce((sum, ring) => sum + ringArea(ring), 0));
  return { lat: Math.atan(Math.sinh(best.y * radians)) / radians,
    lng: ((best.x + 180) % 360 + 360) % 360 - 180, area };
}

/** Computed once from existing geometry; never edits boundaries or uses all-territory bbox midpoints. */
export function countryLabelAnchors(feature: Feature): CountryLabelAnchor[] {
  const polygons: Position[][][] = [];
  function collect(geometry: Geometry) {
    if (geometry.type === "Polygon") polygons.push(geometry.coordinates);
    else if (geometry.type === "MultiPolygon") polygons.push(...geometry.coordinates);
    else if (geometry.type === "GeometryCollection") geometry.geometries.forEach(collect);
  }
  collect(feature.geometry);
  return polygons.map(interiorAnchor).filter((p): p is CountryLabelAnchor => Boolean(p)).sort((a, b) => b.area - a.area);
}

export type CountryLabelCandidate = { id: string; name: string; center: CountryLabelAnchor };
export type CountryLabelSize = { width: number; height: number };

/** Suppress collisions in screen space; never push a label away from its territory. */
export function layoutCountryLabels(
  candidates: CountryLabelCandidate[], selected: string,
  project: (anchor: CountryLabelAnchor) => Point,
  measure: (name: string, selected: boolean) => CountryLabelSize,
): CountryLabelCandidate[] {
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  return [...candidates].sort((a, b) => Number(b.name === selected) - Number(a.name === selected)
    || b.center.area - a.center.area || a.name.localeCompare(b.name)).filter(label => {
    const { x, y } = project(label.center), size = measure(label.name, label.name === selected);
    const box = { left: x - size.width / 2 - 3, right: x + size.width / 2 + 3,
      top: y - size.height / 2 - 3, bottom: y + size.height / 2 + 3 };
    if (placed.some(p => box.left < p.right && box.right > p.left && box.top < p.bottom && box.bottom > p.top)) return false;
    placed.push(box);
    return true;
  });
}
