import type { StudySummary } from "@/lib/studySummary";
import { datasetSummary } from "@/lib/datasetSummary";

export default function DataNotice({ studies }: { studies: StudySummary[] }) {
  const summary = datasetSummary(studies);
  if (!studies.length) return null;
  return <aside className="data-notice review-notice" aria-label="Evidence review status">
    <div className="review-counts">
      {!!summary.gold && <span>{summary.gold} gold set · reviewed</span>}
      {!!summary.modelReviewed && <span>{summary.modelReviewed} model · reviewed</span>}
      {!!summary.modelUnreviewed && <span className="review-pending-count">{summary.modelUnreviewed} model · not reviewed</span>}
    </div>
    {!!summary.modelUnreviewed && <p>Unreviewed model labels are provisional. Records rejected during the manual review process have been excluded. The reviewed sample does not establish an error rate for the entire dataset.</p>}
    {!!summary.demo && <p>This view also includes {summary.demo} simulated records. Their classifications and locations are illustrative.</p>}
  </aside>;
}
