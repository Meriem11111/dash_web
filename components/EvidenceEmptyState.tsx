export default function EvidenceEmptyState({ onClear }: { onClear: () => void }) {
  return <div className="evidence-empty-state" role="status"><p>No studies match.</p><button type="button" className="outline-button" onClick={onClear}>Clear filters</button></div>;
}
