# Landscape Evidence — website and database guide

An evidence explorer for CIMMYT / CGIAR. Choose a program, select studies, and explore countries, agroecological principles and impact domains.

**The website works without a database.** It reads 351 real local records: 27 supervisor-reviewed gold-set records, 6 supervisor-reviewed model records and 318 unreviewed model records. Review badges distinguish them throughout the evidence view.

## 1. Run the website

Use Node.js 22.18 or newer and npm. Open a terminal in this project folder:

```bash
npm ci
npm run dev
```

Open **http://localhost:3000**. If the terminal prints another port, use that address. Stop the server with **Ctrl+C**.

For a production build:

```bash
npm run build
npm start
```

### Existing Vercel project: private dataset at build time

The existing `mfl-dashboard` project uses the private `mfl-dashboard-blob` store
connected to Production and Preview. Keep `STUDY_DATA_SOURCE=local` (or unset).
`vercel.json` selects `npm run build`, whose `prebuild` step downloads:

- `dataset-v1/records_goldset.json`
- `dataset-v1/records_corpus_001.json`
- `dataset-v1/records_corpus_rest.json`

The pinned `@vercel/blob` SDK uses `BLOB_STORE_ID` and Vercel-managed OIDC
authentication automatically. No static read-write token is used. Local
development and local builds skip the download and use the existing local JSON
files without Blob authentication.

`scripts/dataset-manifest.json` contains only filenames, expected record counts
and SHA-256 checksums of the approved original bytes. All three private downloads
must pass UTF-8/JSON, record-array and checksum validation before any files are
written into `data/study-records/`. Missing files, missing OIDC access, unexpected
legacy JSON and changed bytes stop the build. Existing different files are never
overwritten. Upload the original bytes without reformatting; future dataset
versions require an intentional manifest update and a new build.

The filesystem loader, normalization and output-file tracing remain unchanged.
The JSON files belong only in the server deployment, never in `public/` or client
imports. The site continues to expose its existing public summaries, study
previews and CSV exports; original JSON and internal source fields are not new
public downloads. Credentials and upstream response bodies are never logged by
the download script. See [Vercel Private Storage](https://vercel.com/docs/vercel-blob/private-storage).

Research exports, legacy datasets, real research test fixtures and generated
reports are ignored by Git. Some files already exist in Git history: untracking
and ignore rules do not erase historical copies. No history rewriting is part of
this setup. Do not push historical research data to a new remote inadvertently.

Use `npm run test:dataset-build` for isolated tests with synthetic records and no
network or credentials. Real-data regression tests still require the local,
ignored fixtures. Updating the existing Vercel project keeps its assigned URL and
domains; no new project or deployment is created by these code changes.

## 2. What the website contains

| Page | Address | Purpose |
| --- | --- | --- |
| Home | `/` | Introduces the platform and its 11 programs and initiatives. |
| Program overview | `/programs/multifunctional-landscapes` | Describes a program and links to studies and CGSpace publications. |
| Study picker | `/innovations?program=multifunctional-landscapes` | Searches, filters and selects studies in that program. |
| General dashboard | `/dashboard` | Explores the complete evidence catalogue. |
| Program dashboard | `/dashboard?program=multifunctional-landscapes` | Explores one program's studies. |
| Selected dashboard | `/dashboard?program=multifunctional-landscapes&study=STUDY_ID` | Explores selected studies; repeat `study=` for multiple IDs. |

The usual visitor journey:

1. Choose a program on the home page.
2. Click **Technological innovations**.
3. Search/filter and tick the studies you want. Selection stays as you change pages and filters.
4. Click **Explore in the dashboard**.
5. Explore the map, evidence flow and study records.
6. Use **Edit selection** to return to the picker.

The dashboard has summary counts, country/scale/principle/domain filters, country shading, location pins, an interactive evidence-flow chart and a searchable study table. CSV downloads and map/chart PNG downloads are available. Light/dark theme and map-colour preferences are stored in the browser.

### Researcher tools

- **Share this view** copies a URL containing the program, selected studies, country/scale/principle/domain filters, text search, sort order, table page and open study preview. Reloading or using Back/Forward restores the view. If clipboard access is unavailable, a selectable link is shown instead.
- Filter options include matching counts, such as `Kenya (14)`. Counts apply the other filters and search; zero-count choices are disabled. **Clear filters** removes the active filters and search while retaining program/study scope.
- In **Evidence records**, click a row or its title to open the study drawer. It includes bibliographic metadata, classifications, confidence, direction, assessment basis, source quotes and text character positions, named places, locations and extraction details. Expand a classification label to see its supporting quotes. Close it with the close button, Escape or the backdrop. Internal reviewer notes remain in source files.
- Click a table column heading to sort; click again to reverse it. **Export CSV** downloads every matching record in that order, across all pages. It includes IDs, publication URLs, review status, extraction metadata and classifications with directions, assessment bases, source quotes and character positions. No BibTeX/RIS export is provided.
- Open **About & methodology** at `/about` for the glossary, classification process, counting rules, limitations and extraction dates derived from the current records.

Example shared dashboard URL:

```text
/dashboard?program=multifunctional-landscapes&country=Kenya&principle=Diversity&sort=Year&direction=desc&page=2
```

The current build has a country study-count map and weighted flow diagram, not an active heatmap. The methodology page records the evidence-statement heatmap convention separately: cells count coded statements, not unique publications. A shared URL re-runs against the available dataset; save the CSV and extraction dates when you need a fixed analysis snapshot.

**Reading the charts:** shading counts studies. Ribbons show weighted connections between labels on the same studies, not proof that a practice caused an outcome. A publication belonging to two programs appears in both program views but once in the general catalogue. One study may cover several countries or sites.

## 3. Use the location pins

1. Open `/dashboard` and scroll to **Where the evidence comes from**.
2. Leave **Study pins** checked.
3. Select a teal circle to open the compact study panel directly below the map. It shows the title, country, year, scale, principles, impact domains and source link. The selected pin is lavender.
4. Each study with valid coordinates has one pin. If a study has several sites, its first valid site is used; list the primary site first.
5. Try the **Kenya** country filter. Region tabs show other regions.

Pins use the exact filtered study array supplied by the dashboard, with no separate country or topic filtering. Country shading continues to reflect scale, principle and domain filters so other countries remain available to select.

The coverage line counts studies with sites across the filtered evidence view, not only inside the visible map viewport. Pins use latitude followed by longitude and sit above the country colours. Studies at identical coordinates stay in place; the panel's Previous/Next controls let you browse every study at that location. The panel sits outside the map so it cannot cover the geography or controls. Closing it leaves the current filters unchanged.

### Supplied locations and missing coordinates

- Only one of the 351 records has supplied coordinates. Twenty-nine have no country metadata. The map shades countries from metadata without inferring countries from text mentions.
- No invented coordinates are added. Named places appear separately in the record preview as text mentions.
- Missing/invalid coordinates produce no pin. The study remains in country counts, charts and the table.
- Keep missing coordinates `null`. Do not replace them with zero: `0, 0` is a real geographical position.
- Use `precision: "approximate"` for a village/region centre. Use `"exact"` only when supported by the source. The panel labels approximate or illustrative locations.
- No external geocoding service is called.

## 4. The shared data layer

Every page needing study data calls the same function:

```ts
import { getStudies } from "@/lib/getStudies";

const studies = await getStudies();
```

```text
Local JSON files OR Supabase table
                 ↓
lib/studySource.ts — fetchStudyRecords()
                 ↓
lib/normalizeStudies.ts — normalizeStudies()
                 ↓
lib/getStudies.ts — getStudies()
                 ↓
Home, study picker, dashboard, charts and map
```

| File | Responsibility |
| --- | --- |
| `lib/getStudies.ts` | Single study-data entry point for pages. |
| `lib/studySource.ts` | Chooses the source; connect another database here. |
| `lib/supabaseStudySource.ts` | Reads all Supabase pages and unwraps each row's `record`. |
| `lib/normalizeStudies.ts` | Maps raw fields to a consistent `Study` and merges duplicate publication IDs. |
| `lib/studyDetails.ts` | Keeps public bibliographic metadata, classifications and source excerpts for the preview drawer. |
| `lib/evidenceView.ts` | Shared URL parsing, filtering, option counts, sorting and CSV serialization. |
| `lib/useEvidenceView.ts` | Synchronizes client controls with the URL and browser history. |
| `lib/datasetSummary.ts` | Derives methodology counts and extraction dates from the records. |
| `lib/studyLocations.ts` | Validates/merges sites and selects one valid pin per study. |
| `lib/studyReview.ts` | Derives review badges from the supplied extraction metadata. |
| `lib/programs.ts` | Defines programs and collection matching. |
| `lib/studyScope.ts` | Applies program and study-selection restrictions. |
| `components/CountryMap.tsx` | Map layout, country coverage and pin visibility. |
| `components/StudyLocationPins.tsx` | Teal circle markers, selection and keyboard access. |
| `components/StudyMapCard.tsx` | Compact research details, shared-location navigation and source links. |
| `components/EvidenceRecords.tsx` | Sortable dashboard table and record-preview triggers. |
| `components/StudyPreviewDrawer.tsx` | Full public study record, source excerpts and accessible modal behavior. |
| `app/about/page.tsx` | About, methodology, glossary, counting rules and source-derived data dates. |
| `app/globals.css` | Shared appearance, responsive layouts and themes. |

The normalized `Study` contains `id`, `Mock`, `Collections`, `Title`, `Url`, `Year`, `Countries`, `Regions`, `Scale`, `Principles`, `Domains`, `Innovation`, `Locations` and `Details`. Each location contains `name`, `country`, `lat`, `lon`, `precision`, `source` and `mock`. `Details` contains public bibliographic fields, classification confidence and provenance, and extraction metadata; internal reviewer notes stay in the raw source.

Database reads happen on the server. The dashboard receives normalized studies as props and does not query the database directly.

### Missing and incomplete fields

Optional fields and sections may be omitted, `null`, or empty. The importer normalizes them before records reach the dashboard and ignores incomplete entries in classification, place and quote lists.

| Missing data | Dashboard behavior |
| --- | --- |
| Title | Shows “Untitled study”. |
| Scale | Shows “Unspecified”. |
| Abstract, authors, dates or other publication metadata | Shows “Not supplied” where the field is displayed. |
| Country | Keeps the study in records and the evidence flow, without shading a country for it. |
| Coordinates or named places | Shows the available information without inventing locations or map pins. |
| Principles or impact domains | Keeps the study; the flow uses “No principle” or “No domain”. |
| Supporting quotes | Keeps the classification and states that no supporting quote was supplied. |
| Quote page or character offsets | Shows available positions; otherwise shows “Text position not supplied”. |

Sparse records remain usable in previews, filters, sorting, charts and CSV exports. Schema records still require `deterministic.item_uuid` or a stable `handle` so publications can be identified and deduplicated reliably.

## 5. Agree on the format with your teammate

Ask for one completed example before importing everything. Confirm a stable publication ID, collection membership, country names, and whether studies can have several sites.

This is a **format example**. Replace its UUID, title, URL, classifications and coordinates with verified values before importing it as real research:

```json
{
  "schema_version": "2",
  "extracted_by": "manual",
  "deterministic": {
    "item_uuid": "11111111-1111-4111-8111-111111111111",
    "title": "Replace with the real publication title",
    "url": "https://example.org/publication",
    "issued": "2026-01",
    "country": ["Kenya"],
    "region": ["Africa"],
    "collections": ["SP Multifunctional Landscapes"]
  },
  "probabilistic": {
    "scale": { "value": "plot-herd" },
    "agroecological_principles": [{ "code": "Efficiency" }],
    "impact_domains": [{ "code": "Environmental" }],
    "geolocation": {
      "locations": [
        {
          "name": "Replace with the verified site name",
          "country": "Kenya",
          "lat": -0.3,
          "lon": 36.08,
          "precision": "approximate",
          "source": "Replace with the coordinate source"
        }
      ]
    }
  }
}
```

For several sites, add more objects to `locations`. For several countries, list them in `deterministic.country` and give **each site** its own `country`.

The existing single-site format also works. Put this object inside `probabilistic.geolocation`:

```json
{
  "name": "Verified site name",
  "country": "Kenya",
  "lat": -0.3,
  "lon": 36.08,
  "precision": "approximate",
  "source": "Verified coordinate source"
}
```

Coordinate rules:

- Use WGS84 decimal degrees. Latitude: **-90 to 90**. Longitude: **-180 to 180**.
- Numbers are preferred; numeric strings work too. Empty strings, booleans and invalid values are ignored.
- Both `lon` and `lng` are accepted at the raw-data boundary; the normalized field is `lon`.
- A list of valid sites takes priority over the single pair. If no list entry is valid, the single pair is used if valid.
- Leaflet uses latitude then longitude. GeoJSON uses longitude then latitude; convert into named fields in the adapter.
- Altitude is not needed. Places mentioned only as background should not automatically become study sites.
- If coordinates are in separate database columns, construct `probabilistic.geolocation` in the source adapter.

## 6. Test a real record before connecting the database

1. Save the completed, unwrapped record as `data/study-records/my-real-study.json`. A file can contain one object or an array.
2. Leave `STUDY_DATA_SOURCE` unset or set it to `local`.
3. Refresh the development page.
4. Find its title and check the program, countries, classifications and pins.

Local mode reads every JSON file directly in `data/study-records/`. The active exports are `records_goldset.json`, `records_corpus_001.json` and `records_corpus_rest.json`; the demo fixtures have been removed. The legacy `data/studies.json` is not read. Local-file changes need a rebuild in production.

## 7. Connect Supabase when it is ready

The adapter is implemented. With this table format, switching sources requires environment settings rather than dashboard changes.

### Step 1 — Confirm the table

The built-in adapter expects a table in the exposed `public` schema with:

| Column | Type | Contents |
| --- | --- | --- |
| `id` | UUID | Publication UUID; also used for stable pagination. |
| `record` | JSONB | A complete schema-v2 object with `deterministic` and `probabilistic`. |

If a suitable table does not exist, create one in the Supabase SQL Editor:

```sql
create table public.studies (
  id uuid primary key,
  record jsonb not null check (jsonb_typeof(record) = 'object')
);

alter table public.studies enable row level security;
revoke all on table public.studies from anon, authenticated;
grant select on table public.studies to service_role;
```

Use publication-ready records: visitors can see their normalized metadata. Ensure the Data API is enabled for the `public` schema. The website's adapter only reads data.

### Step 2 — Import one verified record

In the Table Editor, create a row whose `id` matches `deterministic.item_uuid`, then paste the **whole record** from section 5 into its `record` column after replacing the example values.

For JSON row imports, the wrapper is:

```json
[
  {
    "id": "11111111-1111-4111-8111-111111111111",
    "record": {
      "schema_version": "2",
      "extracted_by": "manual",
      "deterministic": {
        "item_uuid": "11111111-1111-4111-8111-111111111111",
        "title": "Replace with the verified title",
        "country": ["Kenya"],
        "collections": ["SP Multifunctional Landscapes"]
      },
      "probabilistic": {
        "geolocation": { "lat": null, "lon": null }
      }
    }
  }
]
```

This minimal example has no pin until verified coordinates are added. Database imports use the `{ id, record }` wrapper; local study files use unwrapped records.

### Step 3 — Add server settings

If `.env.local` does not already exist, copy the template:

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```dotenv
STUDY_DATA_SOURCE=supabase
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_SECRET_KEY=YOUR_SERVER_SECRET_KEY
SUPABASE_STUDIES_TABLE=studies
```

Get the URL and a current server secret key (`sb_secret_...`) from your teammate or project settings. The adapter sends it in the `apikey` header. Keep it in `.env.local` or hosting server settings; never add `NEXT_PUBLIC_` to the variable name. `.env.local` is ignored by Git. See the official [Supabase API key guide](https://supabase.com/docs/guides/getting-started/api-keys).

### Step 4 — Restart and verify

1. Stop the server with **Ctrl+C**.
2. Run `npm run dev` again.
3. Open `/dashboard`; it should show **only database studies**.
4. Search for the imported title.
5. Check the correct program's picker.
6. Verify its pin and country if coordinates are supplied; review precision in the source record.
7. Import the remaining approved records after the sample works.

Supabase mode never adds local demo studies or mock pins. Connection errors are reported rather than silently switching to preview data. The adapter reads all pages in stable `id` order, including projects with a lower API row limit. See [PostgREST pagination](https://docs.postgrest.org/en/stable/references/api/pagination_count.html).

Reads use `cache: "no-store"`. Reload to fetch database changes; an open dashboard does not subscribe to live updates. Restart after environment changes. Browser navigation may reuse an existing page until refreshed.

### Step 5 — Configure production

Add the same four settings to your hosting provider and rebuild/redeploy. Check the dashboard and one program selection. This setup needs a Next.js server; a static-only host cannot read the live database.

To return to the local JSON exports, set `STUDY_DATA_SOURCE=local` and restart/redeploy.

### If the real database has another format

Only the source adapter needs changing. `fetchStudyRecords()` must return a `Promise<unknown[]>` of unwrapped schema-v2 records.

For example, if the JSON column is `payload`, change the Supabase adapter's selection and unwrapping from `record` to `payload`. If metadata is in separate columns, build the `deterministic` and `probabilistic` objects there. Preserve pagination and server-side credentials. Pages and charts still use `getStudies()`.

## 8. Troubleshooting

| Problem | Check |
| --- | --- |
| No pin | Fields must be under `probabilistic.geolocation`; check coordinate names, ranges and filters. |
| Pin disappears when selecting a country | Check that the study belongs to that country in `deterministic.country`; pins use the same filtered studies as the dashboard. |
| Several studies share one position | Select the pin and use Previous/Next in the panel to browse them. Their coordinates remain unchanged. |
| Study absent from its program | Check `deterministic.collections`, not just `programs` or `initiatives`. Names, slugs and collection UUIDs work. |
| Simulated records remain | Check the source setting. In local mode, remove demo files when finished with them. |
| Supabase HTTP 401/403 | Check URL, server secret key, Data API access and table grants. |
| Supabase HTTP 404 | Check table name and exposed `public` schema. |
| Invalid database row | Expected: `{ "id": "...", "record": { ... } }`. |
| Missing publication ID | Supply `deterministic.item_uuid` or a stable handle. |
| Database changes do not appear | Reload; restart after environment changes. |

Collection IDs and established country-display rules are in [data/INTEGRATION.md](data/INTEGRATION.md). Original geography and supplied research files are preserved.

## 9. Checks and maintenance

```bash
npm run test:map
npm run test:data
npm run test:evidence
npm run test:programs
npm run test:flow
npx tsc --noEmit --incremental false
npm run build
```

Tests cover coordinate validation, one pin per study, multiple sites, duplicates, mock isolation, all 11 program workflows, pagination and clear errors. Missing-field regression checks exercise omitted/null sections, empty fields, incomplete list entries and incorrect optional field types through previews, filters, sorting, charts and CSV exports. Data-source tests use fake HTTP responses; they do not contact a real database.

Keep this README updated whenever behavior, data handling, setup or verification instructions change.

The historical `scripts/generate-demo-coverage.mjs` utility creates synthetic fixtures and is not part of normal use. Running it would add simulated records to the active folder again; the production data loader never adds invented pins.

Photo credits are in `public/photos/CREDITS.md`. Before future Next.js edits, follow `AGENTS.md` and read the installed guides in `node_modules/next/dist/docs/`.
