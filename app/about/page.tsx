import type { Metadata } from "next";
import Link from "@/components/NavigationLink";
import SiteHeader from "@/components/SiteHeader";
import { getStudies } from "@/lib/getStudies";
import { datasetSummary } from "@/lib/datasetSummary";

export const metadata: Metadata = { title: "About & methodology | Landscape Evidence", description: "Understand the evidence catalogue, classification, counting rules, glossary and data dates." };
const formatDate = (date: string) => date ? new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)) : "Not supplied";
const glossary = [
  ["Study", "One publication record, identified by its CGSpace item UUID or stable handle. Several sites, tags or collection memberships do not create additional unique studies."],
  ["Evidence statement", "An individual coded finding or source passage used in evidence synthesis. A publication can contain several statements, including findings with different directions or assessment bases."],
  ["Agroecological principle", "A classification describing the agroecological features examined in a study, such as Diversity or Efficiency. Several principles may be assigned to one study."],
  ["Impact domain", "The area of an assessed outcome, such as Environment, Economic, Social or Human Condition. A domain label alone does not say that an outcome improved."],
  ["Scale", "The coded unit at which an innovation is applied, such as plot/herd, farm or landscape. It is distinct from the number of farms adopting an innovation or the geographical extent of a publication."],
  ["Confidence", "The extractor's confidence in a classification. It is not a study-quality score, an effect size, or a probability that a practice works."],
  ["Assessment basis", "How an outcome was assessed. Measured findings and perceived or reported outcomes should be distinguished when the record supplies that information."],
  ["Provenance", "The source excerpts, text character offsets and page references supporting a classification, together with extraction dates and rulebook versions when supplied."],
  ["Collection", "A CGSpace publication group associated with a program or initiative. Collection membership, rather than related program keywords, determines inclusion in a program view."],
  ["Illustrative location", "An invented coordinate used to demonstrate the interface. Approximate real locations instead represent a named area or centre and must be labelled accordingly."],
];

export default async function AboutPage() {
  const summary = datasetSummary(await getStudies());
  return <><SiteHeader active="about" /><main id="top" className="dashboard-main methodology-main">
    <div className="breadcrumb"><Link href="/">Home</Link><span>/</span>About &amp; methodology</div>
    <div className="page-heading"><div><p className="eyebrow">Understanding the evidence</p><h1>About &amp; methodology</h1><p className="intro">What the records represent, how classifications are used, and how to read the dashboard.</p></div><Link href="/dashboard" className="outline-button">Explore the evidence</Link></div>
    <nav className="methodology-contents" aria-label="On this page"><a href="#data-date">Data &amp; dates</a><a href="#classification">Classification</a><a href="#counting">Counting rules</a><a href="#glossary">Glossary</a><a href="#limits">Limitations</a></nav>
    <section id="data-date" className="methodology-section"><h2>Data and dates</h2>
      <dl className="methodology-data"><div><dt>Study records</dt><dd>{summary.total.toLocaleString("en-US")}</dd></div><div><dt>Gold set · reviewed</dt><dd>{summary.gold}</dd></div><div><dt>Model · Reviewed</dt><dd>{summary.modelReviewed}</dd></div><div><dt>Model · not reviewed</dt><dd>{summary.modelUnreviewed}</dd></div><div><dt>Latest recorded extraction</dt><dd>{formatDate(summary.latestExtraction)}</dd></div><div><dt>Latest supplied research extraction</dt><dd>{formatDate(summary.latestRealExtraction)}</dd></div></dl>
      <p>These dates come from the records&apos; extraction metadata. They are not publication dates, the date of your visit, or a claim that every record was reviewed on that day. A record without an extraction date remains marked as not supplied in its preview.</p>
      {summary.demo > 0 && <aside className="methodology-callout"><strong>This catalogue currently includes simulated data.</strong><p>Preview records illustrate navigation, filters, uneven country coverage and pin behaviour. Their titles, years, classifications and locations must not be cited as research. Demo links open program collections; supplied research links open individual publications when available.</p></aside>}
    </section>
    <section id="classification" className="methodology-section"><h2>How classification works</h2><p>The catalogue contains {summary.gold} manually reviewed, hand-labelled gold-set records and {summary.modelReviewed + summary.modelUnreviewed} corpus records labelled by Qwen3-30B. Of the model records, {summary.modelReviewed} have been manually reviewed and {summary.modelUnreviewed} await review. In the initial corpus batch, the model read 200 reports and accepted 38; 6 records rejected during manual review were excluded. Six retained records incorporate manual review corrections. The reviewed sample does not establish an error rate for the entire dataset. Review badges come from <code>extracted_by</code>, independently of classification confidence.</p>
      <ol><li><strong>Import publication metadata.</strong> Titles, authors, dates, countries and collection memberships are read from the source record.</li><li><strong>Import coded classifications.</strong> Innovation eligibility, scale, agroecological principles and impact domains are read from the extraction&apos;s classification fields. This website displays those classifications; it does not infer new findings from titles.</li><li><strong>Retain supporting evidence.</strong> The study preview exposes available confidence labels, outcome directions, assessment bases, source excerpts, extraction dates and rulebook versions.</li><li><strong>Normalize and deduplicate.</strong> Records with the same publication UUID or handle count once. Collection memberships, country labels, principles, domains and locations are merged.</li><li><strong>Apply the view.</strong> Program scope and any selected study IDs are applied before dashboard filters. Within one dropdown, counts apply all the other filters and the text search. An option with zero matches is unavailable until another filter changes.</li></ol>
      <p>Classification is interpretive. Confidence and provenance help users inspect a decision; they do not replace expert review or establish the strength of an effect. Internal reviewer notes are not presented as public research findings.</p>
    </section>
    <section id="counting" className="methodology-section"><h2>What the numbers count</h2>
      <div className="table-scroll"><table className="methodology-table"><thead><tr><th>View</th><th>Counting unit</th><th>How to interpret it</th></tr></thead><tbody>
        <tr><td>Summary cards, filters and records</td><td>Unique study records</td><td>A publication counts once in the current view.</td></tr>
        <tr><td>Country map</td><td>Studies associated with each country</td><td>A multi-country study can appear in several countries. Summing countries can exceed the unique study total.</td></tr>
        <tr><td>Study pins</td><td>One valid primary location per study</td><td>Latitude precedes longitude. Missing or invalid coordinates produce no pin but do not remove the study. Shared positions can be browsed in the map&apos;s details panel.</td></tr>
        <tr><td>Evidence flow</td><td>Weighted study contributions</td><td>Each study contributes one unit at each stage, divided across its labels. Links show co-occurring classifications, not causal effects. The largest ten country groups are shown separately; others are grouped.</td></tr>
        <tr><td>Evidence-statement heatmap</td><td>Individual coded evidence statements</td><td>Heatmap cells count evidence statements, not unique studies. One publication may contribute several statements to a cell or across cells.</td></tr>
      </tbody></table></div>
      <p className="methodology-callout">This build currently displays the country map and weighted evidence-flow diagram. It does not yet render an evidence-statement heatmap. The heatmap rule above defines the statement-based counting convention and must not be used to reinterpret current map or flow totals.</p>
      <p>CSV downloads contain all records matching the current filters and search, in the selected sort order, across every table page. They include record IDs, review status, extraction metadata, and classifications with their directions, assessment bases, quotes and text positions.</p>
    </section>
    <section id="glossary" className="methodology-section"><h2>Glossary</h2><dl className="methodology-glossary">{glossary.map(([term, definition]) => <div key={term}><dt>{term}</dt><dd>{definition}</dd></div>)}</dl></section>
    <section id="limits" className="methodology-section"><h2>Scope and limitations</h2><p>This is a catalogue of imported evidence, not a complete inventory of all research in a country. More records indicate greater coverage in this dataset, not better outcomes or stronger evidence. No matching records means no match in this catalogue; it does not establish that research does not exist.</p><p>Missing metadata is displayed explicitly. Country boundaries and labels follow this site&apos;s configured display geography. Supplied classifications, including disagreements or low-confidence values, should be assessed against the original publication and its supporting excerpts.</p><p>A shared URL preserves the program, selected studies, filters, search, sorting, table page and open preview. It re-runs against the available data when opened; it is not a frozen historical dataset snapshot. For a fixed record of an analysis, retain the CSV export and the extraction dates.</p></section>
    <footer className="site-footer"><span>CIMMYT / CGIAR</span><Link href="/dashboard">Evidence dashboard</Link><a href="#top">Back to top</a></footer>
  </main></>;
}
