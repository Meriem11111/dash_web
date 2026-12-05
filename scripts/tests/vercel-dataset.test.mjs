import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { datasetManifest, prepareDataset } from "../prepare-vercel-dataset.mjs";

const oidc = { VERCEL: "1", VERCEL_ENV: "preview", BLOB_STORE_ID: "store_example", VERCEL_OIDC_TOKEN: "test-only-token" };

async function fixture(t) {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "vercel-dataset-test-"));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const contents = datasetManifest.files.map((_, index) => Buffer.from(JSON.stringify([{ example: index }])));
  const manifest = { version: "dataset-v1", files: datasetManifest.files.map((file, index) => ({
    name: file.name, records: 1, sha256: createHash("sha256").update(contents[index]).digest("hex"),
  })) };
  const calls = [];
  const getBlob = async (pathname, options) => {
    calls.push({ pathname, options });
    return { statusCode: 200, stream: new Response(contents[manifest.files.findIndex(file => pathname.endsWith(file.name))]).body };
  };
  return { projectRoot, contents, manifest, getBlob, calls, environment: oidc, directory: path.join(projectRoot, "data/study-records") };
}

test("local development and local builds need no Blob credentials and preserve local files", async t => {
  const f = await fixture(t);
  await mkdir(f.directory, { recursive: true });
  const original = Buffer.from("local research placeholder");
  await writeFile(path.join(f.directory, "existing.json"), original);
  for (const environment of [{}, { VERCEL: "1", VERCEL_ENV: "development" }]) {
    assert.deepEqual(await prepareDataset({ ...f, environment }), { skipped: true });
  }
  assert.equal(f.calls.length, 0);
  assert.deepEqual(await readFile(path.join(f.directory, "existing.json")), original);
});

test("Preview and Production retrieve private files using SDK-managed OIDC and preserve exact bytes", async t => {
  for (const VERCEL_ENV of ["preview", "production"]) {
    const f = await fixture(t);
    assert.deepEqual(await prepareDataset({ ...f, environment: { ...oidc, VERCEL_ENV } }), { skipped: false, files: 3, records: 3 });
    assert.deepEqual((await readdir(f.directory)).sort(), f.manifest.files.map(file => file.name).sort());
    for (let i = 0; i < f.manifest.files.length; i++) {
      assert.deepEqual(await readFile(path.join(f.directory, f.manifest.files[i].name)), f.contents[i]);
      assert.equal(f.calls[i].pathname, `dataset-v1/${f.manifest.files[i].name}`);
      assert.equal(f.calls[i].options.access, "private");
      assert.equal(f.calls[i].options.useCache, false);
      assert.equal(f.calls[i].options.token, undefined);
      assert.equal(f.calls[i].options.oidcToken, undefined);
    }
    await prepareDataset(f); // Identical existing files can be reused safely.
  }
});

test("missing OIDC configuration and incompatible data sources fail before downloading", async t => {
  const f = await fixture(t);
  for (const environment of [
    { ...oidc, BLOB_STORE_ID: "" },
    { ...oidc, VERCEL_OIDC_TOKEN: "", BLOB_READ_WRITE_TOKEN: "no-static-fallback" },
    { ...oidc, STUDY_DATA_SOURCE: "supabase" },
  ]) await assert.rejects(prepareDataset({ ...f, environment }), /OIDC authentication is unavailable|STUDY_DATA_SOURCE=local/);
  assert.equal(f.calls.length, 0);
});

test("missing files, incomplete reads and SDK failures fail without writing a partial dataset or leaking errors", async t => {
  for (const getBlob of [
    async () => null,
    async () => ({ statusCode: 304, stream: null }),
    async () => { throw new Error("sensitive-token-and-response"); },
    async () => ({ statusCode: 200, stream: new ReadableStream({ start(controller) { controller.error(new Error("sensitive-stream-error")); } }) }),
  ]) {
    const f = await fixture(t);
    await assert.rejects(prepareDataset({ ...f, getBlob }), error => {
      assert.match(error.message, /Missing required private Blob|No complete file|Unable to download/);
      assert.doesNotMatch(error.message, /sensitive/);
      return true;
    });
    await assert.rejects(readdir(f.directory), { code: "ENOENT" });
  }
});

test("malformed JSON, incorrect record shape/count and changed checksums stop the entire snapshot", async t => {
  for (const text of ["invalid JSON", "{}", "[null]", "[]", '[{"example":0}] ']) {
    const f = await fixture(t);
    const normalGet = f.getBlob;
    const getBlob = (pathname, options) => pathname.endsWith(f.manifest.files[0].name)
      ? { statusCode: 200, stream: new Response(text).body } : normalGet(pathname, options);
    await assert.rejects(prepareDataset({ ...f, getBlob }), /invalid UTF-8 JSON|expected an array|checksum mismatch/);
    await assert.rejects(readdir(f.directory), { code: "ENOENT" });
  }
});

test("legacy JSON is rejected and existing different originals are never overwritten", async t => {
  const f = await fixture(t);
  await mkdir(f.directory, { recursive: true });
  const legacy = path.join(f.directory, "demo-01.json");
  await writeFile(legacy, "[]");
  await assert.rejects(prepareDataset(f), /Unexpected JSON files/);
  assert.equal(f.calls.length, 0);
  await rm(legacy);
  const original = path.join(f.directory, f.manifest.files[0].name);
  await writeFile(original, "original bytes");
  await assert.rejects(prepareDataset(f), /refusing to overwrite/);
  assert.equal(await readFile(original, "utf8"), "original bytes");
  assert.equal((await readdir(f.directory)).length, 1);
});

test("the build entry point exits nonzero with a clear error and no authentication secrets", () => {
  const result = spawnSync(process.execPath, [new URL("../prepare-vercel-dataset.mjs", import.meta.url).pathname], {
    encoding: "utf8",
    env: { ...process.env, ...oidc, BLOB_STORE_ID: "", VERCEL_OIDC_TOKEN: "secret-oidc", BLOB_READ_WRITE_TOKEN: "secret-static", STUDY_DATA_SOURCE: "local" },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[dataset\] Build stopped: Private Blob OIDC authentication is unavailable/);
  assert.doesNotMatch(result.stdout + result.stderr, /secret-oidc|secret-static/);
});
