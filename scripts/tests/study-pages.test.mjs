import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader(new Map([
  ["server-only", {}],
  ["next/navigation", { notFound() { throw new Error("Not found"); }, redirect(path) { throw new Error(`Redirect: ${path}`); } }],
  ["components/dashboard", { default: () => null }],
  ["components/StudySelector", { default: () => null }],
  ["components/SiteHeader", { default: () => null }],
]));
const full = await load("lib/getStudies").getStudies();
const DashboardPage = load("app/dashboard/page").default;
const InnovationsPage = load("app/innovations/page").default;
const { summarizeStudy } = load("lib/studySummary");
const { getStudyPins } = load("lib/studyLocations");
const { scopeStudies } = load("lib/studyScope");
const { programs } = load("lib/programs");

test("dashboard and innovations expose identical summaries in every program without changing membership or pin coordinates", async () => {
  for (const program of [undefined, ...programs]) {
    const expected = scopeStudies(full, program);
    const query = program ? { program: program.slug } : {};
    const dashboard = await DashboardPage({ searchParams: Promise.resolve(query) });
    assert.deepEqual(dashboard.props.studies, expected.map(summarizeStudy));
    assert.deepEqual(dashboard.props.studyPins, getStudyPins(expected));
    assert.equal(dashboard.props.initialPreview, undefined);
    assert.equal(dashboard.props.completeStudies, undefined, "no full catalogue may cross the client boundary");
    assert.match(dashboard.props.revision, /^[a-f0-9]{64}$/);
    if (program) {
      const picker = await InnovationsPage({ searchParams: Promise.resolve(query) });
      const props = picker.props.children[1].props;
      assert.deepEqual(props.studies, expected.map(summarizeStudy));
      assert.equal(props.completeStudies, undefined);
      assert.equal(props.revision, dashboard.props.revision);
    }
  }
});

test("direct preview URLs seed exactly the matching complete record, including off-page records", async () => {
  const study = full[0];
  const query = { preview: study.id, page: "999", study: [study.id] };
  const page = await DashboardPage({ searchParams: Promise.resolve(query) });
  assert.deepEqual(page.props.initialPreview, study);
  assert.deepEqual(page.props.studies, [summarizeStudy(study)]);
  for (const extra of [{ q: "no-match-999" }, { preview: "unknown-id" }, { study: [full[1].id] }]) {
    const invalid = await DashboardPage({ searchParams: Promise.resolve({ ...query, ...extra }) });
    assert.equal(invalid.props.initialPreview, undefined);
  }
  const foreign = full.find(study => !scopeStudies(full, programs[0]).some(own => own.id === study.id));
  const outOfProgram = await DashboardPage({ searchParams: Promise.resolve({ program: programs[0].slug, preview: foreign.id }) });
  assert.equal(outOfProgram.props.initialPreview, undefined);
});

test("preview loading and failures never misrepresent unloaded fields as missing research information", () => {
  const Drawer = load("components/StudyPreviewDrawer").default;
  const summary = summarizeStudy(full[0]);
  const pending = renderToStaticMarkup(createElement(Drawer, { summary, loading: true, onClose() {} }));
  assert.match(pending, /aria-busy="true"/);
  assert.match(pending, /Loading complete study record/);
  assert.doesNotMatch(pending, /Not supplied|Classification details were not supplied/);
  const failed = renderToStaticMarkup(createElement(Drawer, { summary, error: "Please retry", onRetry() {}, onClose() {} }));
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Try again/);
  assert.doesNotMatch(failed, /Not supplied|Classification details were not supplied/);
});
