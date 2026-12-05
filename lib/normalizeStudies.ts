import { displayCountryName, normalizeCountryNames } from "@/lib/countryDisplay";
import { normalizeLocations, mergeLocations, type StudyLocation } from "@/lib/studyLocations";
import { normalizeStudyDetails, mergeStudyDetails, type StudyDetails } from "@/lib/studyDetails";

export type { StudyLocation } from "@/lib/studyLocations";

/**
 * One Study = one publication (one CGSpace item).
 * A study can have several countries, principles and domains, so those are arrays.
 */
export type Study = {
  id: string;
  Mock: boolean;
  Collections: string[]; // many-to-many membership from deterministic.collections
  Title: string;
  Url: string;
  Year: string;
  Countries: string[];
  Regions: string[];
  Scale: string;
  Principles: string[];
  Domains: string[];
  Innovation: string; // is_technological_innovation.value ("" if unknown)
  Locations: StudyLocation[];
  Details: StudyDetails;
};

type Rec = Record<string, unknown>;

const object = (value: unknown): Rec =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Rec : {};

const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

const str = (v: unknown): string =>
  typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) ? String(v).trim() : "";

const list = (v: unknown): string[] =>
  array(v).map(str).filter(Boolean);

const unique = (xs: string[]) => Array.from(new Set(xs));

/* ---------- NEW format: the teammate's database (schema.md) ---------- */
function fromSchema(r: Rec): Study {
  const d = object(r.deterministic);
  const p = object(r.probabilistic);

  // country: CGSpace metadata first, geolocation block as fallback
  const geo = object(p.geolocation);
  const hasMetadata = list(d.country).length || list(d.country_iso3).length || list(d.country_iso2).length;
  const countries = hasMetadata
    ? normalizeCountryNames(list(d.country), array(d.country_iso3).map(str), array(d.country_iso2).map(str))
    : normalizeCountryNames(list(geo.country_from_metadata), array(geo.iso3).map(str), array(geo.iso2).map(str));

  return {
    id: str(d.item_uuid) || str(d.handle),
    Mock: r.extracted_by === "mock-data",
    Collections: unique(list(d.collections)),
    Title: str(d.title) || "Untitled study",
    Url: str(d.url),
    Year: str(d.issued).slice(0, 4),
    Countries: countries,
    Regions: unique(list(d.region)),
    Scale: str(object(p.scale).value) || "Unspecified",
    Principles: unique(
      array(p.agroecological_principles).map((x) => str(object(x).code)).filter(Boolean)
    ),
    Domains: unique(
      array(p.impact_domains).map((x) => str(object(x).code)).filter(Boolean)
    ),
    Innovation: str(object(p.is_technological_innovation).value),
    Locations: normalizeLocations(p.geolocation, countries, r.extracted_by === "mock-data")
      .map(location => ({ ...location, country: displayCountryName(location.country) })),
    Details: normalizeStudyDetails(r),
  };
}

/* ---------- OLD flat format (kept so the dashboard still works until the new data lands) ---------- */
function pick(r: Rec, ...keys: string[]): string {
  for (const k of keys) {
    const value = str(r[k]);
    if (value) return value;
  }
  return "";
}

function fromFlat(r: Rec, i: number): Study {
  const principle = pick(r, "Agroecological_Principles", "Principle");
  const domain = pick(r, "Impact_Domain", "Domain");
  const country = pick(r, "Country");
  return {
    id: pick(r, "Study_ID", "id") || String(i),
    Mock: false,
    Collections: list(r.Collections).length ? unique(list(r.Collections)) : [pick(r, "Collection_ID")].filter(Boolean),
    Title: pick(r, "Study_Title_or_Source", "Title") || "Untitled study",
    Url: "",
    Year: "",
    Countries: normalizeCountryNames(country ? [country] : [], [pick(r, "Country_ISO3", "ISO3")], [pick(r, "Country_ISO2", "ISO2")]),
    Regions: [],
    Scale: pick(r, "Scale") || "Unspecified",
    Principles: principle ? [principle] : [],
    Domains: domain ? [domain] : [],
    Innovation: "",
    Locations: [],
    Details: normalizeStudyDetails({}),
  };
}

export function normalizeStudies(records: unknown[]): Study[] {
  const byId = new Map<string, Study>();
  records.forEach((record, index) => {
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      throw new Error(`Study record ${index + 1} must be a JSON object.`);
    }
    const r = record as Rec;
    const study = "deterministic" in r || "probabilistic" in r || "schema_version" in r ? fromSchema(r) : fromFlat(r, index);
    if (!study.id) throw new Error(`Study record ${index + 1} is missing item_uuid or handle.`);
    const existing = byId.get(study.id);
    if (existing) {
      for (const key of ["Collections", "Countries", "Regions", "Principles", "Domains"] as const) {
        existing[key] = unique([...existing[key], ...study[key]]);
      }
      existing.Mock ||= study.Mock;
      existing.Locations = mergeLocations(existing.Locations, study.Locations);
      existing.Details = mergeStudyDetails(existing.Details, study.Details);
    } else byId.set(study.id, study);
  });
  return [...byId.values()];
}
