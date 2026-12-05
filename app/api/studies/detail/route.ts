import { checkStudyRevision, loadStudyCatalogue, publicStudy, readStudyRequest, resolveStudyView, studyErrorResponse, StudyRequestError } from "@/lib/server/studyCatalogue";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const context = await readStudyRequest(request, true);
    const catalogue = await loadStudyCatalogue();
    checkStudyRevision(catalogue.revision, context.revision);
    const { matching } = resolveStudyView(catalogue.studies, context);
    const study = matching.find(study => study.id === context.id);
    if (!study) throw new StudyRequestError(404, "Study not found in this view.");
    return Response.json({ study: publicStudy(study) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return studyErrorResponse(error); }
}
