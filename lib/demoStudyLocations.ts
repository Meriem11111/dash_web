/** Invented preview sites, never extracted from publications or applied to real studies. */
const sites: Record<string, { name: string; lat: number; lon: number }[]> = {
  Morocco: [{ name: "Mock site near Meknes", lat: 33.88, lon: -5.52 }],
  Kenya: [{ name: "Mock site near Nakuru", lat: -0.3, lon: 36.08 }, { name: "Mock site near Machakos", lat: -1.52, lon: 37.26 }],
  Ethiopia: [{ name: "Mock site near Hawassa", lat: 7.05, lon: 38.48 }],
  Rwanda: [{ name: "Mock site near Musanze", lat: -1.5, lon: 29.63 }],
  Tanzania: [{ name: "Mock site near Morogoro", lat: -6.83, lon: 37.66 }],
  Uganda: [{ name: "Mock site near Jinja", lat: 0.45, lon: 33.2 }],
  Senegal: [{ name: "Mock site near Fatick", lat: 14.34, lon: -16.41 }, { name: "Mock site near Kaolack", lat: 14.15, lon: -16.07 }],
  Mali: [{ name: "Mock site near Segou", lat: 13.43, lon: -6.26 }],
  Zambia: [{ name: "Mock site near Kabwe", lat: -14.44, lon: 28.45 }],
  Malawi: [{ name: "Mock site near Lilongwe", lat: -13.98, lon: 33.78 }],
  India: [{ name: "Mock site near Pune", lat: 18.52, lon: 73.86 }],
  Vietnam: [{ name: "Mock site near Can Tho", lat: 10.04, lon: 105.75 }],
  Jordan: [{ name: "Mock site near Madaba", lat: 31.72, lon: 35.79 }],
  Brazil: [{ name: "Mock site near Goiania", lat: -16.68, lon: -49.25 }],
};

/** Add a small, repeatable sample per country/collection at the local-source boundary. */
export function addDemoLocations(records: unknown[]): unknown[] {
  const covered = new Set<string>();
  return records.map(value => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if (record.extracted_by !== "mock-data") return value;
    const d = record.deterministic as Record<string, unknown> | undefined;
    const p = record.probabilistic as Record<string, unknown> | undefined;
    if (!d || !p) return value;
    const geo = p.geolocation as Record<string, unknown> | undefined;
    // Preserve coordinates explicitly supplied in fixtures.
    if ((Array.isArray(geo?.locations) && geo.locations.length) || (geo?.lat != null && geo?.lon != null)) return value;
    const countries = Array.isArray(d.country) ? d.country.filter((c): c is string => typeof c === "string") : [];
    const collections = Array.isArray(d.collections) && d.collections.length ? d.collections.map(String) : ["unassigned"];
    const locations = countries.flatMap(country => {
      if (!sites[country] || collections.every(collection => covered.has(`${collection}:${country}`))) return [];
      collections.forEach(collection => covered.add(`${collection}:${country}`));
      return sites[country].map(site => ({ ...site, country, precision: "approximate", mock: true, source: "Invented demonstration coordinates; not research locations" }));
    });
    if (!locations.length) return value;
    return { ...record, probabilistic: { ...p, geolocation: { ...geo, locations } } };
  });
}
