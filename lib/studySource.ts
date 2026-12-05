import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fetchSupabaseStudyRecords } from "@/lib/supabaseStudySource";

/**
 * Data-source boundary. Select local preview or Supabase with STUDY_DATA_SOURCE.
 * Other databases only need an adapter returning raw schema-v2 records here.
 * UI components never read local files or talk to the database.
 */
export async function fetchStudyRecords(): Promise<unknown[]> {
  const source = process.env.STUDY_DATA_SOURCE?.trim() || "local";
  if (source === "supabase") {
    return fetchSupabaseStudyRecords({
      url: process.env.SUPABASE_URL?.trim() || "",
      key: process.env.SUPABASE_SECRET_KEY?.trim() || "",
      table: process.env.SUPABASE_STUDIES_TABLE?.trim() || "studies",
    });
  }
  if (source !== "local") throw new Error(`Unknown STUDY_DATA_SOURCE: ${source}. Use local or supabase.`);
  return fetchLocalStudyRecords();
}

async function fetchLocalStudyRecords(): Promise<unknown[]> {
  const directory = path.join(process.cwd(), "data", "study-records");
  const files = (await readdir(directory)).filter(file => file.endsWith(".json")).sort();
  const batches = await Promise.all(files.map(async file => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(path.join(directory, file), "utf8"));
    } catch (error) {
      throw new Error(`Unable to read study JSON file ${file}.`, { cause: error });
    }
    return Array.isArray(parsed) ? parsed : [parsed];
  }));
  return batches.flat();
}
