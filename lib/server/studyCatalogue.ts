import "server-only";

import { createHash } from "node:crypto";
import { getStudies, type Study } from "@/lib/getStudies";
import { findProgram } from "@/lib/programs";
import { scopeStudies } from "@/lib/studyScope";
import { matchesEvidence, readEvidenceView, sortEvidence } from "@/lib/evidenceView";
import type { StudyDetailRequest, StudyRequest } from "@/lib/studyRequests";

export class StudyRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Request-local reads only: no mutations, persistent cache or source changes. */
export async function loadStudyCatalogue() {
  const studies = await getStudies();
  const revision = createHash("sha256").update(JSON.stringify(studies)).digest("hex");
  return { studies, revision };
}

export function resolveStudyView(studies: Study[], context: Pick<StudyRequest, "view" | "query">) {
  const params = new URLSearchParams(context.query);
  const slug = params.get("program");
  const program = findProgram(slug ?? undefined);
  if (slug && !program) throw new StudyRequestError(404, "Program not found.");
  if (context.view === "innovations" && !program) throw new StudyRequestError(400, "Choose a program first.");
  const ids = context.view === "dashboard" ? params.getAll("study") : [];
  const scoped = scopeStudies(studies, program, ids.length ? ids : undefined);
  const view = readEvidenceView(params);
  const matching = sortEvidence(scoped.filter(study => matchesEvidence(study, view)), view.sort, view.direction);
  return { scoped, matching, view };
}

export async function readStudyRequest(request: Request, detail: true): Promise<StudyDetailRequest>;
export async function readStudyRequest(request: Request, detail?: false): Promise<StudyRequest>;
export async function readStudyRequest(request: Request, detail = false): Promise<StudyRequest | StudyDetailRequest> {
  let body: unknown;
  try { body = await request.json(); } catch { throw new StudyRequestError(400, "Invalid study request."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new StudyRequestError(400, "Invalid study request.");
  const input = body as Record<string, unknown>;
  if ((input.view !== "dashboard" && input.view !== "innovations") ||
      typeof input.query !== "string" || input.query.length > 100_000 ||
      typeof input.revision !== "string" || !/^[a-f0-9]{64}$/.test(input.revision) ||
      (detail && (typeof input.id !== "string" || !input.id || input.id.length > 4096))) {
    throw new StudyRequestError(400, "Invalid study request.");
  }
  const context: StudyRequest = { view: input.view, query: input.query, revision: input.revision };
  return detail ? { ...context, id: input.id as string } : context;
}

export function checkStudyRevision(actual: string, expected: string) {
  if (actual !== expected) throw new StudyRequestError(409, "The study collection has changed. Reload this page to use the updated records.");
}

export function studyErrorResponse(error: unknown) {
  const status = error instanceof StudyRequestError ? error.status : 503;
  const message = error instanceof StudyRequestError ? error.message : "Study information is temporarily unavailable. Please try again.";
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Explicit public allowlist; raw source objects and internal notes never leave the server. */
export function publicStudy(study: Study): Study {
  const details = study.Details;
  const excerpt = (source: Study["Details"]["locationProvenance"][number]) => ({
    quote: source.quote, page: source.page, charStart: source.charStart, charEnd: source.charEnd, match: source.match,
  });
  return {
    id: study.id, Mock: study.Mock, Collections: [...study.Collections], Title: study.Title,
    Url: study.Url, Year: study.Year, Countries: [...study.Countries], Regions: [...study.Regions],
    Scale: study.Scale, Principles: [...study.Principles], Domains: [...study.Domains], Innovation: study.Innovation,
    Locations: study.Locations.map(site => ({ name: site.name, country: site.country, lat: site.lat, lon: site.lon, precision: site.precision, source: site.source, mock: site.mock })),
    Details: {
      authors: [...details.authors], affiliations: [...details.affiliations], issued: details.issued,
      documentType: details.documentType, language: details.language, accessRights: details.accessRights,
      license: details.license, handle: details.handle, innovationName: details.innovationName,
      extractedAt: details.extractedAt, extractedBy: details.extractedBy, rulebookVersion: details.rulebookVersion,
      schemaVersion: details.schemaVersion, abstract: details.abstract, innovationCount: details.innovationCount,
      places: details.places.map(place => ({ name: place.name, adminLevel: place.adminLevel })),
      locationProvenance: details.locationProvenance.map(excerpt),
      classifications: details.classifications.map(item => ({
        kind: item.kind, label: item.label, confidence: item.confidence, direction: item.direction,
        assessmentBasis: item.assessmentBasis, provenance: item.provenance.map(excerpt),
      })),
    },
  };
}
