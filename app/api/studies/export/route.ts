import { studiesCsv } from "@/lib/evidenceView";
import { checkStudyRevision, loadStudyCatalogue, publicStudy, readStudyRequest, resolveStudyView, studyErrorResponse } from "@/lib/server/studyCatalogue";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const context = await readStudyRequest(request);
    const catalogue = await loadStudyCatalogue();
    checkStudyRevision(catalogue.revision, context.revision);
    const { matching } = resolveStudyView(catalogue.studies, context);
    const filename = context.view === "dashboard" ? "landscape-evidence.csv" : "technological-innovations.csv";
    return new Response(studiesCsv(matching.map(publicStudy)), { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    } });
  } catch (error) { return studyErrorResponse(error); }
}
