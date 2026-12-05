export type ReviewStatus = "gold" | "model-reviewed" | "model-unreviewed" | "unknown";

/** Review status comes from the export, never from classification confidence. */
export function studyReview(extractedBy = ""): { status: ReviewStatus; label: string; description: string } {
  const source = extractedBy.trim().toLowerCase();
  if (source.startsWith("gold set")) return { status: "gold", label: "Gold set · reviewed", description: "Hand-labelled; verdict and labels manually reviewed." };
  if (source.startsWith("model")) {
    if (source.endsWith("reviewed by the supervisor")) return { status: "model-reviewed", label: "Model · supervisor reviewed", description: "Model extraction incorporating manual review corrections." };
    return { status: "model-unreviewed", label: "Model · not reviewed", description: "Model extraction awaiting manual review. Treat its labels as provisional." };
  }
  return { status: "unknown", label: "Review status not supplied", description: "The extraction metadata does not establish a review status." };
}

/** Presentation only: preserve the original extraction identifier in records and exports. */
export function displayExtractionSource(extractedBy = ""): string {
  return extractedBy.replace(/reviewed by the supervisor/gi, "manually reviewed");
}
