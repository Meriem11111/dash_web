import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createSourceLoader } from "./load-source.mjs";

const source = createSourceLoader();
const full = await source("lib/getStudies").getStudies();
const { programs } = source("lib/programs");
const { scopeStudies } = source("lib/studyScope");
const { DEFAULT_VIEW, matchesEvidence, sortEvidence, studiesCsv } = source("lib/evidenceView");
const revision = createHash("sha256").update(JSON.stringify(full)).digest("hex");
let reads = 0;
const load = createSourceLoader(new Map([
  ["server-only", {}],
  ["lib/getStudies", { getStudies: async () => { reads++; return full; } }],
]));
const detail = load("app/api/studies/detail/route").POST;
const csv = load("app/api/studies/export/route").POST;
const context = { view: "dashboard", query: "", revision };
const request = body => new Request("http://localhost/api/studies/detail", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const csvBytes = async response => Buffer.from(await response.arrayBuffer());

test("every public field, classification, source quote and location has exact detail-response parity for all 351 records", async () => {
  const original = JSON.stringify(full);
  for (const study of full) {
    const before = reads;
    const response = await detail(request({ ...context, id: study.id }));
    assert.equal(response.status, 200);
    assert.equal(reads, before + 1, "one catalogue read per detail request");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { study });
  }
  assert.equal(JSON.stringify(full), original);
});

test("all 16 CSV columns are byte-for-byte identical across the full catalogue, every program and both export scopes", async () => {
  const original = JSON.stringify(full);
  for (const program of [undefined, ...programs]) {
    const studies = scopeStudies(full, program);
    for (const view of ["dashboard", "innovations"]) {
      if (!program && view === "innovations") continue;
      const params = new URLSearchParams(program ? { program: program.slug } : {});
      const selected = studies.slice(0, 2).map(study => study.id);
      selected.forEach(id => params.append("study", id));
      params.set("page", "999");
      params.set("preview", "irrelevant-to-export");
      params.set("sort", "Year"); params.set("direction", "desc");
      const expected = view === "dashboard" ? studies.filter(study => selected.includes(study.id)) : studies;
      const before = reads;
      const response = await csv(request({ ...context, view, query: params.toString() }));
      assert.equal(response.status, 200);
      assert.equal(reads, before + 1, "one catalogue read per export, not per row");
      assert.deepEqual(await csvBytes(response), Buffer.from(studiesCsv(sortEvidence(expected, "Year", "desc"))));
      assert.equal(response.headers.get("content-disposition"), `attachment; filename="${view === "dashboard" ? "landscape-evidence.csv" : "technological-innovations.csv"}"`);
    }
  }
  const allResponse = await csv(request(context));
  assert.deepEqual(await csvBytes(allResponse), Buffer.from(studiesCsv(sortEvidence(full, "Title", "asc"))));
  const query = "country=Kenya&q=soil&sort=Countries&direction=desc&page=2";
  const response = await csv(request({ ...context, query }));
  const expected = full.filter(study => matchesEvidence(study, { ...DEFAULT_VIEW, country: "Kenya", q: "soil" }));
  assert.deepEqual(await csvBytes(response), Buffer.from(studiesCsv(sortEvidence(expected, "Countries", "desc"))));
  assert.equal(JSON.stringify(full), original);
});

test("detail scope enforces program, selected IDs and active filters, independently of pagination", async () => {
  const program = programs[0];
  const own = scopeStudies(full, program);
  const foreign = full.find(study => !own.some(item => item.id === study.id));
  const query = new URLSearchParams({ program: program.slug, study: own[0].id, page: "999" }).toString();
  assert.equal((await detail(request({ ...context, query, id: own[0].id }))).status, 200);
  for (const id of [foreign.id, own[1].id, "unknown-study"]) assert.equal((await detail(request({ ...context, query, id }))).status, 404);
  assert.equal((await detail(request({ ...context, query: `${query}&q=impossible-study-999`, id: own[0].id }))).status, 404);
  assert.equal((await csv(request({ ...context, query: "program=unknown" }))).status, 404);
  assert.equal((await csv(request({ ...context, view: "innovations" }))).status, 400);
});

test("invalid requests, changed catalogues and backend failures never expose private error information", async () => {
  for (const handler of [detail, csv]) {
    for (const body of [null, [], {}, { ...context, view: "other" }, { ...context, query: [] }, { ...context, revision: "bad" }]) {
      const before = reads;
      assert.equal((await handler(request(body))).status, 400);
      assert.equal(reads, before, "invalid bodies must not load data");
    }
    const changed = await handler(request({ ...context, revision: "0".repeat(64), id: full[0].id }));
    assert.equal(changed.status, 409);
    assert.match((await changed.json()).error, /Reload this page/);
    const broken = createSourceLoader(new Map([["server-only", {}], ["lib/getStudies", { getStudies: async () => { throw new Error("PRIVATE_SECRET /private/source/path"); } }]]));
    const name = handler === detail ? "detail" : "export";
    const response = await broken(`app/api/studies/${name}/route`).POST(request({ ...context, id: full[0].id }));
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /PRIVATE_SECRET|private\/source/);
  }
  assert.equal((await detail(new Request("http://localhost", { method: "POST", body: "{" }))).status, 400);
});

test("public allowlist excludes internal keys even if they appear on a normalized object", () => {
  const study = structuredClone(full[0]);
  const expected = structuredClone(study);
  study.internal_notes = "PRIVATE_SENTINEL";
  study.Details.reviewer_notes = "PRIVATE_SENTINEL";
  study.Details.classifications[0].internal_notes = "PRIVATE_SENTINEL";
  if (study.Details.classifications[0].provenance[0]) study.Details.classifications[0].provenance[0].reviewer = "PRIVATE_SENTINEL";
  const result = load("lib/server/studyCatalogue").publicStudy(study);
  assert.deepEqual(result, expected);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_SENTINEL/);
});

test("opaque handle-style IDs survive detail lookup without changing their spelling", async () => {
  const study = { ...full[0], id: "10568/opaque handle" };
  const records = [study];
  const revision = createHash("sha256").update(JSON.stringify(records)).digest("hex");
  const isolated = createSourceLoader(new Map([["server-only", {}], ["lib/getStudies", { getStudies: async () => records }]]));
  const response = await isolated("app/api/studies/detail/route").POST(request({ ...context, revision, id: study.id }));
  assert.deepEqual(await response.json(), { study });
});
