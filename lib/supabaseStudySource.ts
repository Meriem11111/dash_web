type SupabaseStudyConfig = { url: string; key: string; table: string };

/** Server-side, read-only adapter for a table with id + schema-v2 JSON in record. */
export async function fetchSupabaseStudyRecords(
  config: SupabaseStudyConfig,
  request: typeof fetch = fetch,
): Promise<unknown[]> {
  if (!config.url || !config.key) throw new Error("Supabase study source needs SUPABASE_URL and SUPABASE_SECRET_KEY. See README.md.");
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(config.table)) throw new Error("SUPABASE_STUDIES_TABLE must be a plain table name.");
  const base = new URL(config.url);
  if (base.protocol !== "https:" && !(base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))) {
    throw new Error("SUPABASE_URL must use HTTPS (or HTTP on localhost for local development).");
  }
  const records: unknown[] = [];
  const seen = new Set<string>();
  for (let offset = 0; ; ) {
    const url = new URL(`/rest/v1/${config.table}`, base);
    url.searchParams.set("select", "id,record");
    url.searchParams.set("order", "id.asc");
    url.searchParams.set("limit", "500");
    url.searchParams.set("offset", String(offset));
    const response = await request(url, {
      headers: { apikey: config.key, Prefer: "count=exact" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Unable to load Supabase studies (HTTP ${response.status}). Check the table, Data API access and server key.`);
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) throw new Error("Supabase studies response must be an array of rows.");
    if (!rows.length) break;
    for (const value of rows) {
      const row = value as { id?: unknown; record?: unknown } | null;
      if (!row || typeof row.id !== "string" || !row.id || !row.record || typeof row.record !== "object" || Array.isArray(row.record)) {
        throw new Error("Each Supabase study row must have a string id and a JSON object in record. See README.md.");
      }
      if (seen.has(row.id)) throw new Error("Supabase pagination returned duplicate rows. Retry after the import is complete.");
      seen.add(row.id);
      records.push(row.record);
    }
    // Advance by the actual response size, including projects with lower API limits.
    offset += rows.length;
    const total = response.headers.get("content-range")?.match(/\/(\d+)$/)?.[1];
    if (total !== undefined && offset >= Number(total)) break;
  }
  return records;
}
