import type { Study } from "@/lib/getStudies";
import type { StudyDetails } from "@/lib/studyDetails";

/** Fields required for local search, filters, visualizations and selection. */
export type StudySummary = Omit<Study, "Details"> & {
  Details: Pick<StudyDetails, "authors" | "extractedBy" | "extractedAt">;
};

/** An explicit public projection; never mutate or retain mutable source arrays. */
export function summarizeStudy(study: Study): StudySummary {
  return {
    id: study.id,
    Mock: study.Mock,
    Collections: [...study.Collections],
    Title: study.Title,
    Url: study.Url,
    Year: study.Year,
    Countries: [...study.Countries],
    Regions: [...study.Regions],
    Scale: study.Scale,
    Principles: [...study.Principles],
    Domains: [...study.Domains],
    Innovation: study.Innovation,
    Locations: study.Locations.map(site => ({ name: site.name, country: site.country, lat: site.lat, lon: site.lon, precision: site.precision, source: site.source, mock: site.mock })),
    Details: {
      authors: [...study.Details.authors],
      extractedBy: study.Details.extractedBy,
      extractedAt: study.Details.extractedAt,
    },
  };
}
