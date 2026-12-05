import type { Feature, FeatureCollection } from "geojson";
import { displayCountryName } from "@/lib/countryDisplay";

function featureCode(feature: Feature, keys: string[], length: number): string {
  const properties = feature.properties ?? {};
  for (const key of keys) {
    const value = properties[key];
    if (typeof value === "string" && new RegExp(`^[A-Z]{${length}}$`).test(value.trim().toUpperCase())) {
      return value.trim().toUpperCase();
    }
  }
  return "";
}

export const mapCountryIso2 = (feature: Feature) => featureCode(feature,
  ["ISO_A2_EH", "ISO_A2", "ISO3166-1-Alpha-2", "iso_a2"], 2);

export function mapCountryName(feature: Feature): string {
  const p = feature.properties ?? {};
  return displayCountryName(String(p.name ?? p.NAME ?? p.ADMIN ?? ""),
    featureCode(feature, ["ISO_A3_EH", "ISO_A3", "ISO3166-1-Alpha-3", "iso_a3"], 3), mapCountryIso2(feature));
}

/** All world shapes remain available, regardless of the dashboard's region tabs. */
export function prepareMapFeatures(world: FeatureCollection, moroccoDisplay: Feature): Feature[] {
  const byCountry = new Map<string, Feature>();
  for (const source of world.features) {
    if (mapCountryIso2(source) === "EH") continue;
    const feature = mapCountryIso2(source) === "MA" ? moroccoDisplay : source;
    const name = mapCountryName(feature);
    const existing = byCountry.get(name);
    // A country can span multiple source features (Australia and its offshore islands).
    // Keep every polygon under one identity for labels, selection and zoom bounds.
    if (existing && (existing.geometry.type === "Polygon" || existing.geometry.type === "MultiPolygon")
      && (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon")) {
      byCountry.set(name, { ...existing, geometry: { type: "MultiPolygon", coordinates: [
        ...(existing.geometry.type === "Polygon" ? [existing.geometry.coordinates] : existing.geometry.coordinates),
        ...(feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates),
      ] } });
    } else byCountry.set(name, feature);
  }
  return [...byCountry.values()];
}

/** Labels represent countries, even when geography supplies multiple features per country. */
export function createMapCountryLabels<Center>(features: Feature[], centerOf: (feature: Feature) => Center) {
  const labels = new Map<string, { id: string; name: string; center: Center }>();
  for (const feature of features) {
    const name = mapCountryName(feature);
    if (!labels.has(name)) {
      labels.set(name, { id: `country-label:${name}`, name, center: centerOf(feature) });
    }
  }
  return [...labels.values()];
}

export function unmatchedMapCountries(counts: Record<string, number>, features: Feature[]): string[] {
  const names = new Set(features.map(mapCountryName));
  return Object.keys(counts).filter(country => !names.has(displayCountryName(country)));
}
