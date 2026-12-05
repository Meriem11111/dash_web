import type { StudySummary } from "@/lib/studySummary";
import { studyReview } from "@/lib/studyReview";

function latest(values: string[]) {
  return values.filter(value => /^\d{4}-\d{2}-\d{2}/.test(value) && Number.isFinite(Date.parse(value))).map(value => value.slice(0, 10)).sort().at(-1) ?? "";
}

export function datasetSummary(studies: StudySummary[]) {
  const real = studies.filter(study => !study.Mock);
  return {
    total: studies.length, real: real.length, demo: studies.length - real.length,
    gold: real.filter(study => studyReview(study.Details?.extractedBy).status === "gold").length,
    modelReviewed: real.filter(study => studyReview(study.Details?.extractedBy).status === "model-reviewed").length,
    modelUnreviewed: real.filter(study => studyReview(study.Details?.extractedBy).status === "model-unreviewed").length,
    withoutCountry: studies.filter(study => !study.Countries.length).length,
    latestExtraction: latest(studies.map(study => study.Details?.extractedAt ?? "")),
    latestRealExtraction: latest(real.map(study => study.Details?.extractedAt ?? "")),
    countries: new Set(studies.flatMap(study => study.Countries)).size,
  };
}
