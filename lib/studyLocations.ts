import type { Study } from "@/lib/normalizeStudies";

export type StudyLocation = {
  name: string;
  country: string;
  lat: number;
  lon: number;
  precision: "exact" | "approximate" | "unspecified";
  source: string;
  mock: boolean;
};

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

function coordinate(value: unknown, limit: number): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return;
  if (typeof value === "string" && !value.trim()) return;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : undefined;
}

/** Accept the existing lat/lon pair or a list of sites. Never geocode missing data. */
export function normalizeLocations(value: unknown, countries: string[], mock = false): StudyLocation[] {
  const geo = object(value);
  const normalize = (value: unknown): StudyLocation | undefined => {
    const site = object(value);
    const lat = coordinate(site.lat, 90);
    const lon = coordinate(site.lon ?? site.lng, 180);
    if (lat === undefined || lon === undefined) return;
    return {
      name: text(site.name) || "Study location",
      country: text(site.country) || (countries.length === 1 ? countries[0] : ""),
      lat, lon,
      precision: site.precision === "exact" || site.precision === "approximate" ? site.precision : "unspecified",
      source: text(site.source) || text(geo.geocoder),
      mock: mock || site.mock === true,
    };
  };
  const sites = (Array.isArray(geo.locations) ? geo.locations : [])
    .map(normalize).filter((site): site is StudyLocation => Boolean(site));
  const single = sites.length ? undefined : normalize(geo);
  return mergeLocations([], single ? [single] : sites);
}

export function mergeLocations(first: StudyLocation[], second: StudyLocation[]): StudyLocation[] {
  const sites = new Map<string, StudyLocation>();
  for (const site of [...first, ...second]) {
    const key = JSON.stringify([site.lat, site.lon, site.name, site.country]);
    const previous = sites.get(key);
    // A duplicate must never lose its simulated-data label.
    sites.set(key, previous ? { ...previous, mock: previous.mock || site.mock } : site);
  }
  return [...sites.values()];
}

export type StudyPin = {
  id: string;
  title: string;
  country: string;
  position: [number, number];
  mock: boolean;
};

function isValidLocation(value: unknown): value is StudyLocation {
  if (!value || typeof value !== "object") return false;
  const site = value as StudyLocation;
  return typeof site.lat === "number" && Number.isFinite(site.lat) && Math.abs(site.lat) <= 90
    && typeof site.lon === "number" && Number.isFinite(site.lon) && Math.abs(site.lon) <= 180;
}

/** Use the dashboard's studies directly; choose one valid site per publication. */
export function getStudyPins(studies: Study[]): StudyPin[] {
  const pins = new Map<string, StudyPin>();
  for (const study of studies) {
    if (pins.has(study.id)) continue;
    const location = Array.isArray(study.Locations) ? study.Locations.find(isValidLocation) : undefined;
    if (!location) continue;
    pins.set(study.id, {
      id: study.id,
      title: study.Title,
      country: study.Countries.join(", ") || location.country || "Country not specified",
      position: [location.lat, location.lon],
      mock: study.Mock || location.mock,
    });
  }
  return [...pins.values()];
}
