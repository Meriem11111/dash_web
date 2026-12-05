import { referencePalette } from "@/lib/referencePalette";

export type MapLevel = { min: number; color: string; label: string };
export const DEFAULT_MAP_COLOR = referencePalette.deepTeal;

/** Darken the reference teal with its own charcoal; positive counts stay visible. */
function tealShade(charcoal: number): string {
  const channel = (index: number) => {
    const base = parseInt(referencePalette.deepTeal.slice(index, index + 2), 16);
    const neutral = parseInt(referencePalette.charcoal.slice(index, index + 2), 16);
    return Math.round(base * (1 - charcoal) + neutral * charcoal).toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const defaultLevels: MapLevel[] = [
  { min: 25, color: tealShade(.6), label: "25+" },
  { min: 10, color: tealShade(.4), label: "10 – 24" },
  { min: 3, color: tealShade(.2), label: "3 – 9" },
  { min: 1, color: referencePalette.deepTeal, label: "1 – 2" },
  { min: 0, color: referencePalette.gray, label: "No studies" },
];

export const isMapColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/** Fixed bins make filtered views comparable; custom hues retain bounded contrast. */
export function createMapLevels(color?: string | null): MapLevel[] {
  if (!isMapColor(color) || color.toLowerCase() === DEFAULT_MAP_COLOR) return defaultLevels;
  const [r, g, b] = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : Math.min(.70, delta / (1 - Math.abs(2 * lightness - 1)));
  let hue = 0;
  if (delta !== 0) {
    hue = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  // Even pale, bright and near-black choices keep one-study countries distinct
  // from the fixed neutral. The reference reset uses the exact palette teal.
  const shades = [.12, .18, .24, .30];
  const hexFor = (light: number) => {
    const a = saturation * Math.min(light, 1 - light);
    const channel = (n: number) => {
      const k = (n + hue / 30) % 12;
      const value = light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(value * 255).toString(16).padStart(2, "0");
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
  };
  return defaultLevels.map((level, index) => ({ ...level, color: index < shades.length ? hexFor(shades[index]) : level.color }));
}

export function studyCountColor(count: number, levels: MapLevel[]): string {
  return (levels.find(level => count >= level.min) ?? levels[levels.length - 1]).color;
}
