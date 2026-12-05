import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { get } from "@vercel/blob";

export const datasetManifest = JSON.parse(await readFile(new URL("./dataset-manifest.json", import.meta.url), "utf8"));
class DatasetBuildError extends Error {}

export function validateDatasetFile(bytes, file) {
  let records;
  try {
    records = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new DatasetBuildError(`${file.name}: invalid UTF-8 JSON.`);
  }
  if (!Array.isArray(records) || records.length !== file.records ||
      records.some(record => !record || typeof record !== "object" || Array.isArray(record))) {
    throw new DatasetBuildError(`${file.name}: expected an array of ${file.records} record objects.`);
  }
  if (createHash("sha256").update(bytes).digest("hex") !== file.sha256) {
    throw new DatasetBuildError(`${file.name}: SHA-256 checksum mismatch. Upload the exact approved file; do not reformat it.`);
  }
}

/** Build-time only. Local builds and development never download or overwrite records. */
export async function prepareDataset({
  environment = process.env,
  projectRoot = fileURLToPath(new URL("../", import.meta.url)),
  manifest = datasetManifest,
  getBlob = get,
} = {}) {
  if (environment.VERCEL !== "1" || environment.VERCEL_ENV === "development") return { skipped: true };
  if (environment.STUDY_DATA_SOURCE?.trim() && environment.STUDY_DATA_SOURCE.trim() !== "local") {
    throw new DatasetBuildError("Set STUDY_DATA_SOURCE=local (or leave it unset) for the build-time Blob dataset.");
  }
  if (!environment.BLOB_STORE_ID?.trim() || !environment.VERCEL_OIDC_TOKEN?.trim()) {
    throw new DatasetBuildError("Private Blob OIDC authentication is unavailable. Connect mfl-dashboard-blob to this Vercel environment and enable the Vercel OIDC token. BLOB_STORE_ID is required; no static token fallback is used.");
  }

  const directory = path.join(projectRoot, "data", "study-records");
  let existing = [];
  try { existing = await readdir(directory); } catch (error) { if (error.code !== "ENOENT") throw error; }
  const allowed = new Set(manifest.files.map(file => file.name));
  if (existing.some(name => name.endsWith(".json") && !allowed.has(name))) {
    throw new DatasetBuildError("Unexpected JSON files in data/study-records/. Exclude legacy/demo records from the deployment checkout; only the three manifest files are allowed.");
  }

  // Validate the complete snapshot before writing any files. Never log SDK errors,
  // response bodies or credentials: upstream errors can include sensitive URLs.
  const downloads = await Promise.all(manifest.files.map(async file => {
    const pathname = `${manifest.version}/${file.name}`;
    let result, bytes;
    try {
      result = await getBlob(pathname, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(60_000) });
      if (result?.statusCode === 200 && result.stream) {
        bytes = Buffer.from(await new Response(result.stream).arrayBuffer());
      }
    } catch {
      throw new DatasetBuildError(`Unable to download ${pathname}. Check the private store connection, OIDC access and file availability.`);
    }
    if (!result) throw new DatasetBuildError(`Missing required private Blob: ${pathname}.`);
    if (!bytes) throw new DatasetBuildError(`No complete file received for ${pathname}. Expected HTTP 200 with a readable stream.`);
    validateDatasetFile(bytes, file);
    return { file, bytes };
  }));

  // Existing files are reusable only if identical; do not overwrite local originals
  // even when someone accidentally runs this with Vercel environment variables.
  for (const { file, bytes } of downloads) {
    if (existing.includes(file.name) && !(await readFile(path.join(directory, file.name))).equals(bytes)) {
      throw new DatasetBuildError(`${file.name}: refusing to overwrite an existing different file. Use a clean deployment checkout.`);
    }
  }
  await mkdir(directory, { recursive: true });
  for (const { file, bytes } of downloads) {
    if (!existing.includes(file.name)) await writeFile(path.join(directory, file.name), bytes, { flag: "wx", mode: 0o600 });
  }
  return { skipped: false, files: downloads.length, records: manifest.files.reduce((sum, file) => sum + file.records, 0) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await prepareDataset();
    console.log(result.skipped ? "[dataset] Using local files; private Blob download skipped." :
      `[dataset] Verified ${result.files} private JSON files (${result.records} records).`);
  } catch (error) {
    console.error(`[dataset] Build stopped: ${error instanceof DatasetBuildError ? error.message : "Unable to prepare the server dataset. Check build filesystem access."}`);
    process.exitCode = 1;
  }
}
