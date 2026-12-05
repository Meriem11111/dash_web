/** Keep static icons stable; retain only the latest count icon for each country. */
export function createCountryLabelIconCache<Icon>(create: (name: string, count?: number) => Icon) {
  const plain = new Map<string, Icon>();
  const counted = new Map<string, { count: number; icon: Icon }>();
  return (name: string, count?: number): Icon => {
    if (count === undefined) {
      if (!plain.has(name)) plain.set(name, create(name));
      return plain.get(name)!;
    }
    const cached = counted.get(name);
    if (cached?.count === count) return cached.icon;
    const icon = create(name, count);
    counted.set(name, { count, icon });
    return icon;
  };
}

export type LabelViewport = { south: number; west: number; north: number; east: number };

/** Match wrapped longitudes too, so labels work when the viewport crosses the date line. */
export function isCountryLabelVisible(center: { lat: number; lng: number }, bounds: LabelViewport): boolean {
  if (center.lat < bounds.south || center.lat > bounds.north) return false;
  const span = bounds.east - bounds.west;
  if (span >= 360) return true;
  const width = ((span % 360) + 360) % 360;
  const offset = (((center.lng - bounds.west) % 360) + 360) % 360;
  return offset <= width;
}
