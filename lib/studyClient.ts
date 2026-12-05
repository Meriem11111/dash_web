import type { StudyDetailRequest, StudyRequest } from "@/lib/studyRequests";

export class StudyResponseError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function requestStudyResponse(path: "detail" | "export", context: StudyRequest | StudyDetailRequest, signal: AbortSignal) {
  const response = await fetch(`/api/studies/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(context), signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new StudyResponseError(response.status, typeof body?.error === "string" ? body.error : "Study information could not be loaded. Please try again.");
  }
  return response;
}
