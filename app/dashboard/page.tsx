import { notFound } from "next/navigation";
import Dashboard from "@/components/dashboard";
import { loadStudyCatalogue, publicStudy } from "@/lib/server/studyCatalogue";
import { summarizeStudy } from "@/lib/studySummary";
import { getStudyPins } from "@/lib/studyLocations";
import { scopeStudies } from "@/lib/studyScope";
import { findProgram } from "@/lib/programs";
import { matchesEvidence, queryString, readEvidenceView } from "@/lib/evidenceView";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const program = findProgram(Array.isArray(query.program) ? query.program[0] : query.program);
  if (query.program && !program) notFound();
  const { studies: all, revision } = await loadStudyCatalogue();
  const ids = new Set(Array.isArray(query.study) ? query.study : query.study ? [query.study] : []);
  const studies = scopeStudies(all, program, ids.size ? [...ids] : undefined);
  const initialQuery = queryString(query);
  const view = readEvidenceView(initialQuery);
  const preview = studies.find(study => study.id === view.preview && matchesEvidence(study, view));
  return <Dashboard key={`${program?.slug ?? "all"}:${[...ids].join(",")}`} studies={studies.map(summarizeStudy)} initialPreview={preview ? publicStudy(preview) : undefined} studyPins={getStudyPins(studies)} revision={revision} selected={ids.size > 0} programSlug={program?.slug} initialQuery={initialQuery} />;
}
