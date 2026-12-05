import type { Study } from "@/lib/getStudies";
import type { StudySummary } from "@/lib/studySummary";
import { studyReview } from "@/lib/studyReview";
import { displayCountryName } from "@/lib/countryDisplay";

export const FILTER_KEYS = ["country", "scale", "principle", "domain"] as const;
export type FilterKey = typeof FILTER_KEYS[number];
export const SORT_KEYS = ["Title", "Countries", "Year", "Scale", "Principles", "Domains"] as const;
export type SortKey = typeof SORT_KEYS[number];
export type EvidenceView = Record<FilterKey, string> & {
  q: string; sort: SortKey; direction: "asc" | "desc"; page: number; preview: string;
};
export const DEFAULT_VIEW: EvidenceView = { country: "All", scale: "All", principle: "All", domain: "All", q: "", sort: "Title", direction: "asc", page: 1, preview: "" };

export function readEvidenceView(query: string | URLSearchParams): EvidenceView {
  const params = new URLSearchParams(query);
  const sort = params.get("sort");
  const page = Number(params.get("page"));
  return {
    country: displayCountryName(params.get("country") || "All"), scale: params.get("scale") || "All",
    principle: params.get("principle") || "All", domain: params.get("domain") || "All",
    q: params.get("q") || "", sort: SORT_KEYS.includes(sort as SortKey) ? sort as SortKey : "Title",
    direction: params.get("direction") === "desc" ? "desc" : "asc",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1, preview: params.get("preview") || "",
  };
}

/** Preserve program membership and repeated study IDs when changing the view. */
export function updateEvidenceQuery(query: string, patch: Partial<EvidenceView>): string {
  const params = new URLSearchParams(query);
  const resetPage = FILTER_KEYS.some(key => key in patch) || "q" in patch || "sort" in patch || "direction" in patch;
  const next = { ...patch, ...(resetPage && !("page" in patch) ? { page: 1, preview: "" } : {}) };
  for (const [key, value] of Object.entries(next)) {
    if (value === DEFAULT_VIEW[key as keyof EvidenceView]) params.delete(key);
    else params.set(key, String(value));
  }
  return params.toString();
}

export function queryString(query: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) value.forEach(item => params.append(key, item));
    else if (value !== undefined) params.set(key, value);
  }
  return params.toString();
}

export function filterValues(study: StudySummary, key: FilterKey): string[] {
  return key === "country" ? study.Countries : key === "scale" ? [study.Scale] : key === "principle" ? study.Principles : study.Domains;
}

export function matchesEvidence(study: StudySummary, view: EvidenceView, except?: FilterKey): boolean {
  const search = view.q.trim().toLocaleLowerCase("en");
  if (search && ![study.Title, study.Year, ...study.Countries, ...study.Principles, ...study.Domains, ...(study.Details?.authors ?? [])].join(" ").toLocaleLowerCase("en").includes(search)) return false;
  return FILTER_KEYS.every(key => key === except || view[key] === "All" || filterValues(study, key).includes(view[key]));
}

/** Facet counts apply every other filter, so an option predicts the resulting study count. */
export function evidenceFacets(studies: StudySummary[], view: EvidenceView, key: FilterKey): Record<string, number> {
  const counts: Record<string, number> = { All: 0 };
  for (const study of studies) {
    for (const value of filterValues(study, key)) if (value) counts[value] ??= 0;
    if (!matchesEvidence(study, view, key)) continue;
    counts.All++;
    for (const value of new Set(filterValues(study, key))) if (value) counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

const evidenceCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base", ignorePunctuation: true });

/** Use the same alphabetical label order for table cells and their sort keys. */
export function evidenceCellValue(study: StudySummary, column: SortKey): string {
  const value = study[column];
  const clean = (text: string) => text.trim().replace(/\s+/g, " ");
  if (Array.isArray(value)) return value.map(clean).filter(Boolean).sort(evidenceCollator.compare).join(", ");
  const text = clean(value);
  return column === "Scale" && text === "Unspecified" ? "" : text;
}

export function sortEvidence<T extends StudySummary>(studies: T[], sort: SortKey, direction: "asc" | "desc"): T[] {
  const rows = studies.map(study => ({ study, value: evidenceCellValue(study, sort), title: evidenceCellValue(study, "Title") }));
  return rows.sort((a, b) => {
    const left = a.value, right = b.value;
    const byTitle = () => evidenceCollator.compare(a.title, b.title) || a.study.id.localeCompare(b.study.id);
    // Missing metadata always follows known values, in either direction.
    if (!left || !right) return left ? -1 : right ? 1 : byTitle();
    const result = evidenceCollator.compare(left, right);
    // Keep equal groups readable instead of ordering them by an opaque record ID.
    return (direction === "asc" ? result : -result) || byTitle();
  }).map(row => row.study);
}

export function safePublicationUrl(value: string): string | undefined {
  try { const url = new URL(value); if (["https:", "http:"].includes(url.protocol)) return url.href; } catch { /* Missing link. */ }
}

export function studiesCsv(studies: Study[]): string {
  const quote = (value: string) => `"${(/^[\s]*[=+@-]|^[\t\r]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;
  const header = ["ID", "Title", "Countries", "Year", "Scale", "Principles", "Impact domains", "Collections", "Publication URL", "Demo record", "Locations", "Review status", "Extracted by", "Extraction date", "Abstract", "Classifications and source quotes (JSON)"];
  const rows = studies.map(study => [study.id, study.Title, study.Countries.join("; "), study.Year, study.Scale, study.Principles.join("; "), study.Domains.join("; "), study.Collections.join("; "), study.Url, study.Mock ? "Yes" : "No", study.Locations.map(site => `${site.name}: ${site.lat}, ${site.lon}${site.mock ? " (demo)" : ""}`).join("; "), studyReview(study.Details?.extractedBy).label, study.Details?.extractedBy ?? "", study.Details?.extractedAt ?? "", study.Details?.abstract ?? "", JSON.stringify(study.Details?.classifications ?? [])]);
  return "\uFEFF" + [header, ...rows].map(row => row.map(quote).join(",")).join("\r\n");
}
