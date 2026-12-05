import type { StudyRequest } from "@/lib/studyRequests";
import { requestStudyResponse } from "@/lib/studyClient";

export async function downloadStudies(context: StudyRequest, signal: AbortSignal) {
  const response = await requestStudyResponse("export", context, signal);
  const blob = await response.blob();
  if (signal.aborted) return;
  const filename = context.view === "dashboard" ? "landscape-evidence.csv" : "technological-innovations.csv";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
