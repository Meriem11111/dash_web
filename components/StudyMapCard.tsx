import type { StudySummary } from "@/lib/studySummary";
import type { StudyPin } from "@/lib/studyLocations";
import StudyReviewBadge from "@/components/StudyReviewBadge";

function sourceLink(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch { /* Some imported studies have no publication link. */ }
}

export default function StudyMapCard({ study, pin, nearby, onSelect, onClose }: {
  study: StudySummary;
  pin: StudyPin;
  nearby: StudyPin[];
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const current = nearby.findIndex(item => item.id === study.id);
  const href = sourceLink(study.Url);
  const location = study.Locations.find(site => site.lat === pin.position[0] && site.lon === pin.position[1]);
  const scale = study.Scale === "Unspecified" ? "" : study.Scale.replaceAll("-", " / ");

  return <section className="map-study-card" aria-label="Selected study details">
    <div className="map-study-card-heading">
      <span>Study details</span>
      {pin.mock && <span className="map-study-preview">Demo record</span>}
      <button type="button" className="map-study-close" aria-label="Close study details" onClick={onClose}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg></button>
    </div>
    <div className="map-study-card-body">
      <div className="map-study-summary">
        <p className="map-study-meta">{[pin.country, study.Year, scale].filter(Boolean).join(" · ")}</p>
        <h3 title={study.Title}>{study.Title.replace(/^\[Demo\]\s*/, "")}</h3>
        <StudyReviewBadge extractedBy={study.Details?.extractedBy} />
        {location && <p className="map-study-site">{location.name}{pin.mock ? " · Illustrative location" : location.precision === "approximate" ? " · Approximate location" : ""}</p>}
      </div>
      <dl className="map-study-topics">
        <div><dt>Principles</dt><dd>{study.Principles.join(", ") || "Not classified"}</dd></div>
        <div><dt>Impact domains</dt><dd>{study.Domains.join(", ") || "Not classified"}</dd></div>
      </dl>
    </div>
    <div className="map-study-card-footer">
      {nearby.length > 1 ? <div className="map-study-pagination">
        <button type="button" aria-label="Previous study at this location" disabled={current <= 0} onClick={() => onSelect(nearby[current - 1].id)}>Previous</button>
        <span>{current + 1} of {nearby.length} at this location</span>
        <button type="button" aria-label="Next study at this location" disabled={current >= nearby.length - 1} onClick={() => onSelect(nearby[current + 1].id)}>Next</button>
      </div> : <span className="map-study-single">1 study at this location</span>}
      {href ? <a className="map-study-source" href={href} target="_blank" rel="noreferrer">{study.Mock ? "View program collection" : "Read publication"}</a> : <span className="map-study-single">Publication link unavailable</span>}
    </div>
  </section>;
}
