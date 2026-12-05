export type SourceExcerpt = {
  quote: string; page: number | null; charStart: number | null; charEnd: number | null; match: string;
};
export type Classification = {
  kind: string; label: string; confidence: string; direction: string; assessmentBasis: string;
  provenance: SourceExcerpt[];
};
export type StudyDetails = {
  authors: string[]; affiliations: string[]; issued: string; documentType: string; language: string;
  accessRights: string; license: string; handle: string; innovationName: string;
  extractedAt: string; extractedBy: string; rulebookVersion: string; schemaVersion: string;
  abstract: string; innovationCount: string;
  places: { name: string; adminLevel: string }[]; locationProvenance: SourceExcerpt[];
  classifications: Classification[];
};
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)) ? String(value).trim() : "";
const list = (value: unknown) => Array.isArray(value) ? value.map(text).filter(Boolean) : [];
const position = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const provenance = (value: unknown): SourceExcerpt[] => (Array.isArray(value) ? value : []).map(value => {
  const source = object(value);
  return { quote: text(source.quote), page: position(source.page), charStart: position(source.char_start), charEnd: position(source.char_end), match: text(source.match) };
}).filter(source => source.quote);

/** Public bibliographic and extraction fields; internal reviewer notes stay in the source. */
export function normalizeStudyDetails(value: unknown): StudyDetails {
  const record = object(value), d = object(record.deterministic), p = object(record.probabilistic);
  const geo = object(p.geolocation);
  const classification = (value: unknown, kind: string): Classification => {
    const item = object(value);
    return {
      kind, label: text(item.code ?? item.value), confidence: text(item.confidence), direction: text(item.direction), assessmentBasis: text(item.assessment_basis),
      provenance: provenance(item.provenance),
    };
  };
  return {
    authors: list(d.authors), affiliations: list(d.affiliations), issued: text(d.issued), documentType: text(d.type), language: text(d.language),
    accessRights: text(d.access_rights), license: text(d.license), handle: text(d.handle), innovationName: text(object(p.is_technological_innovation).innovation_name),
    extractedAt: text(record.extracted_at), extractedBy: text(record.extracted_by), rulebookVersion: text(record.rulebook_version), schemaVersion: text(record.schema_version),
    abstract: text(d.abstract), innovationCount: text(object(p.is_technological_innovation).innovation_count),
    places: (Array.isArray(geo.subnational_extracted_from_text) ? geo.subnational_extracted_from_text : []).map(value => {
      const place = object(value);
      return { name: text(place.name), adminLevel: text(place.admin_level) };
    }).filter(place => place.name),
    locationProvenance: provenance(geo.provenance),
    classifications: [
      classification(p.is_technological_innovation, "Technological innovation"), classification(p.scale, "Scale"),
      ...(Array.isArray(p.agroecological_principles) ? p.agroecological_principles : []).map(value => classification(value, "Principle")),
      ...(Array.isArray(p.impact_domains) ? p.impact_domains : []).map(value => classification(value, "Impact domain")),
    ].filter(item => item.label),
  };
}

export function mergeStudyDetails(first: StudyDetails, second: StudyDetails): StudyDetails {
  const result = { ...first };
  for (const key of ["issued", "documentType", "language", "accessRights", "license", "handle", "innovationName", "innovationCount", "abstract", "extractedAt", "extractedBy", "rulebookVersion", "schemaVersion"] as const) result[key] ||= second[key];
  result.authors = [...new Set([...first.authors, ...second.authors])];
  result.affiliations = [...new Set([...first.affiliations, ...second.affiliations])];
  result.classifications = [...new Map([...first.classifications, ...second.classifications].map(item => [JSON.stringify(item), item])).values()];
  result.places = [...new Map([...first.places, ...second.places].map(item => [JSON.stringify(item), item])).values()];
  result.locationProvenance = [...new Map([...first.locationProvenance, ...second.locationProvenance].map(item => [JSON.stringify(item), item])).values()];
  return result;
}
