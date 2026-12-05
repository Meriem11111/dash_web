import type { Feature, Geometry } from "geojson";

/** Read every coordinate once without allocating temporary Leaflet layers or changing geometry. */
export function countryGeometryBounds(feature: Feature): [[number, number], [number, number]] {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  function coordinates(value: unknown) {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") {
      const [lng, lat] = value;
      west = Math.min(west, lng);
      south = Math.min(south, lat);
      east = Math.max(east, lng);
      north = Math.max(north, lat);
    } else for (const child of value) coordinates(child);
  }
  function geometry(value: Geometry) {
    if (value.type === "GeometryCollection") value.geometries.forEach(geometry);
    else coordinates(value.coordinates);
  }
  geometry(feature.geometry);
  return [[south, west], [north, east]];
}
