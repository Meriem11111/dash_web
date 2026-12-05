import { notFound, redirect } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import StudySelector from "@/components/StudySelector";
import { loadStudyCatalogue } from "@/lib/server/studyCatalogue";
import { summarizeStudy } from "@/lib/studySummary";
import { scopeStudies } from "@/lib/studyScope";
import { findProgram } from "@/lib/programs";
import { queryString } from "@/lib/evidenceView";

export default async function InnovationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  if (!query.program) redirect("/#programs");
  const program = findProgram(Array.isArray(query.program) ? query.program[0] : query.program);
  if (!program) notFound();
  const { studies: all, revision } = await loadStudyCatalogue();
  const studies = scopeStudies(all, program);
  const selected = Array.isArray(query.study) ? query.study : query.study ? [query.study] : [];
  return <><SiteHeader active="innovations" program={program} /><StudySelector key={program.slug} studies={studies.map(summarizeStudy)} revision={revision} program={program} initialSelection={selected} initialQuery={queryString(query)} /></>;
}
