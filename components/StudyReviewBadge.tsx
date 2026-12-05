import { studyReview } from "@/lib/studyReview";

export default function StudyReviewBadge({ extractedBy }: { extractedBy?: string }) {
  const review = studyReview(extractedBy);
  return <span className={`review-badge review-${review.status}`} title={review.description}>{review.status === "model-reviewed" ? "Model · Reviewed" : review.label}</span>;
}
