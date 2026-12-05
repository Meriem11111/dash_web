import { countryIdentities } from "@/data/country-identities";

const nameKey = (name: string) => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]/g, "");
const byCode = new Map<string, string>();
const byName = new Map<string, string>();
for (const country of countryIdentities) {
  for (const code of [country.iso3, country.iso2]) if (code) byCode.set(code, country.name);
  for (const name of [country.name, ...country.aliases]) byName.set(nameKey(name), country.name);
}
// Names used by metadata providers beyond Natural Earth's English/formal names.
for (const [name, iso3] of Object.entries({
  "Viet Nam": "VNM",
  "The Socialist Republic of Viet Nam": "VNM",
  "Socialist Republic of Viet Nam": "VNM",
  "Lao PDR": "LAO",
  "Tanzania, United Republic of": "TZA",
  "DR Congo": "COD",
  "Democratic Republic of the Congo": "COD",
  "Republic of the Congo": "COG",
  "Cape Verde": "CPV",
  "Swaziland": "SWZ",
  "East Timor": "TLS",
  "Turkey": "TUR",
  "W. Sahara": "ESH",
})) {
  const canonical = byCode.get(iso3);
  if (canonical) byName.set(nameKey(name), canonical);
}

/** Dashboard-only identity matching. Unknown labels survive for map diagnostics. */
export function displayCountryName(name: string, iso3?: string, iso2?: string): string {
  const canonical = byCode.get(iso3?.trim().toUpperCase() ?? "")
    ?? byCode.get(iso2?.trim().toUpperCase() ?? "")
    ?? byCode.get(name.trim().toUpperCase())
    ?? byName.get(nameKey(name))
    ?? name.trim();
  // Preserve the site's existing display geography.
  return canonical === "W. Sahara" || canonical === "Western Sahara" ? "Morocco" : canonical;
}

/** Code arrays are positional only when complete; partial arrays must not shift names. */
export function normalizeCountryNames(names: string[], iso3: string[] = [], iso2: string[] = []): string[] {
  const normalized = names.length
    ? names.map((name, i) => displayCountryName(name,
      iso3.length === names.length ? iso3[i] : undefined,
      iso2.length === names.length ? iso2[i] : undefined))
    : Array.from({ length: Math.max(iso3.length, iso2.length) }, (_, i) => displayCountryName("", iso3[i], iso2[i]));
  return [...new Set(normalized.filter(Boolean))];
}
