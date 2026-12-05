# Study data integration

## Active local release

The local source reads every `.json` file directly in `data/study-records/`. Files can contain one record or an array. The active folder contains only:

- `records_goldset.json`: 27 hand-labelled records, with verdicts and labels reviewed by Fred.
- `records_corpus_001.json`: 32 Qwen3-30B records, including 6 with supervisor corrections and 26 awaiting review.
- `records_corpus_rest.json`: 292 additional Qwen3-30B records, all awaiting review.

For the initial corpus batch, the model read 200 reports and accepted 38. Fred rejected 6 accepts in his sample; those records are excluded. About half of sampled accepts were wrong. Do not treat this sample as a measured error rate for the full corpus. Across both corpus exports, 6 records are reviewed and 318 await review. Review status is derived from `extracted_by`: a `gold set` prefix identifies the gold set, a `model` prefix identifies model extractions, and the `reviewed by the supervisor` suffix identifies reviewed model records. Confidence does not establish review status.

There are 351 unique publications across 47 countries and all 11 catalog collections. Twenty-nine records lack country metadata; only one has valid coordinates. The latest supplied extraction date is 2026-11-27. No coordinates or countries are inferred from text mentions. Records without map locations remain in the flow and records table. Empty principles, domains, abstracts and places are valid missing data, not negative findings.

The old demo files were removed. The earlier irrigation record is already represented in the gold set; its older version is retained only as `scripts/tests/fixtures/provided-irrigation-study.json` for regression tests, outside the active data folder. `data/studies.json` is legacy and unused. Demo-generation utilities are historical development tools and are not part of the active source pipeline.

## Shared data boundary

`lib/studySource.ts` → `lib/normalizeStudies.ts` → `getStudies()` → pages, filters, charts and map.

`STUDY_DATA_SOURCE=local` is the default. `supabase` selects `lib/supabaseStudySource.ts`; see README.md for server-only configuration. Both sources return raw record arrays. There is no demo enrichment or fallback when the database fails. Local-file changes require a rebuild in production.

Normalization accepts the supplied deterministic/probabilistic layout regardless of whether `schema_version` is a string or a number. Source JSON is preserved unchanged. Publications use `deterministic.item_uuid`, falling back to `handle`; duplicate IDs count once and merge list fields.

Optional sections and fields may be omitted, null or empty. Normalization supplies empty lists and text, uses “Untitled study” for missing titles and “Unspecified” for missing scales, and ignores incomplete list entries. Classifications without source quotes remain visible; quotes without page or character offsets show that the position was not supplied. Missing optional metadata does not remove a publication. A schema record still needs an item UUID or handle to identify it reliably.

Public `Details` preserve authorship, available abstract, innovation description/count, extraction metadata, named places, and each classification's confidence, direction, assessment basis and source quotes. Quotes retain page, `char_start`, `char_end` and match quality. Character offsets refer to the source extracted text, not a PDF page number; absent pages are not invented. Text is rendered as text, not HTML. Internal notes and reviewer briefs are not sent to the UI.

Open a record, then expand a classification label to inspect its supporting quotes. Collections display catalog names and links while retaining the raw identifier. CSV exports include review status, extraction metadata and serialized classification evidence, including quote positions.

## Geography and locations

The site's configured display geography combines Morocco and Western Sahara source polygons under “Morocco.” `data/map-morocco.json` is the derived exterior boundary, regenerated with `node scripts/generate-morocco-map.mjs`; original geography and source records remain unchanged. `lib/countryDisplay.ts` applies the same grouping to normalized countries.

Coordinates can be a `probabilistic.geolocation.lat`/`lon` pair or a `locations` array. Invalid or absent sites produce no pins. Named places under `subnational_extracted_from_text` are shown separately as unverified text mentions, along with available geolocation quotes.

## Collection membership

`lib/programs.ts` matches `deterministic.collections` against catalog UUIDs, collection names and program slugs, case-insensitively with whitespace normalization. Related `programs` and `initiatives` fields do not substitute for collection membership. Missing memberships leave a record visible in the general catalogue only.

| Program | Exported collection name | CGSpace UUID |
| --- | --- | --- |
| Agroecology | CGIAR Initiative on Agroecology | 1a25a23b-4434-47fb-99a7-441d55a32b60 |
| Aquatic Foods | CGIAR Initiative on Aquatic Foods | 92545c45-6347-4bbd-b4ba-b34c05ab2120 |
| Excellence in Agronomy | CGIAR Initiative on Excellence in Agronomy | a80d1192-d4d2-41d0-a544-724f12b86757 |
| Livestock and Climate | CGIAR Initiative on Livestock and Climate | b7af7bd2-aae5-47a1-a92b-765805d71c64 |
| Mixed Farming Systems | CGIAR Initiative on Mixed Farming Systems | 661628f6-daf3-48ac-ae21-41f9ba51b7f8 |
| Nature-Positive Solutions | CGIAR Initiative on Nature-Positive Solutions | 746e468c-8182-4086-a620-2ed8623f8cab |
| NEXUS Gains | CGIAR Initiative on NEXUS Gains | 89fa7aa2-a43c-4cf8-b38c-a6823e06a980 |
| Sustainable Animal Productivity | CGIAR Initiative on Sustainable Animal Productivity | e7f27bd3-aad0-418c-8145-a2e06aa6d6f1 |
| Multifunctional Landscapes | SP Multifunctional Landscapes | 32ac7c8f-6874-4c3a-83b0-6223934600ca |
| Sustainable Animal and Aquatic Foods | SP Sustainable Animal and Aquatic Foods | 246d18a3-fdff-4f05-a918-94b617dc158e |
| Sustainable Farming | SP Sustainable Farming | 906d7b6e-625e-4fa4-8022-9e8e6804232a |

A study shared by two collections appears in both program views and once in the general dashboard. `lib/studyScope.ts` applies membership before selected IDs; repeated `study=<id>` URL parameters cannot bypass scope. Technological innovations require a program; `/innovations` without one redirects to the program chooser.
