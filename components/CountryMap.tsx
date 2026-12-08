"use client";

import { MapContainer, GeoJSON, Marker, Pane, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import type { Layer, PathOptions, LatLngBounds, LeafletMouseEvent } from "leaflet";
import type { Feature, FeatureCollection } from "geojson";
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
// Complete Natural Earth 50m countries; identity matching is shared with data normalization.
import worldData from "@/data/world.json";
import moroccoDisplay from "@/data/map-morocco.json";
import regionCodes from "@/data/map-regions.json";
import { referencePalette } from "@/lib/referencePalette";
import { createMapLevels, isMapColor, studyCountColor, type MapLevel } from "@/lib/mapColorScale";
import Icon from "@/components/Icon";
import StudyLocationPins from "@/components/StudyLocationPins";
import StudyMapCard from "@/components/StudyMapCard";
import MapColorPicker from "@/components/MapColorPicker";
import type { StudyPin } from "@/lib/studyLocations";
import type { StudySummary } from "@/lib/studySummary";
import { mapCountryIso2 as isoOf, mapCountryName as nameOf, prepareMapFeatures, createMapCountryLabels, unmatchedMapCountries } from "@/lib/mapCountries";
import { countryLabelAnchors, createCountryLabelIconCache, isCountryLabelVisible, layoutCountryLabels } from "@/lib/mapLabels";
import { countryGeometryBounds } from "@/lib/mapGeometry";

/* ---------- Regions (ISO-2 codes) ---------- */
type RegionName = keyof typeof regionCodes;
type View = RegionName | "All";

const REGION_CODES = regionCodes;
const VIEWS: View[] = ["Africa", "Middle East", "Asia", "South America", "All"];

const regionOfIso: Record<string, RegionName> = {};
for (const region of Object.keys(REGION_CODES) as RegionName[]) {
  for (const code of REGION_CODES[region].split(" ")) regionOfIso[code] = region;
}

// Apply the site's requested display boundary without editing source geography.
const features = prepareMapFeatures(worldData as unknown as FeatureCollection, moroccoDisplay as Feature);
const mapData: FeatureCollection = { type: "FeatureCollection", features };
const countryBounds = new Map(features.map(feature => [nameOf(feature), L.latLngBounds(countryGeometryBounds(feature))]));

const boundsOf = (fs: Feature[]): LatLngBounds => {
  const combined = L.latLngBounds([]);
  for (const feature of fs) combined.extend(countryBounds.get(nameOf(feature))!);
  return combined;
};

const viewBounds: Record<View, LatLngBounds> = {
  Africa: boundsOf(features.filter((f) => regionOfIso[isoOf(f)] === "Africa")),
  "Middle East": boundsOf(features.filter((f) => regionOfIso[isoOf(f)] === "Middle East")),
  Asia: boundsOf(features.filter((f) => regionOfIso[isoOf(f)] === "Asia")),
  "South America": boundsOf(features.filter((f) => regionOfIso[isoOf(f)] === "South America")),
  All: boundsOf(features),
};
const mapMaxBounds = viewBounds.All.pad(0.3);

// One stable label per country, independently of how many source features it has.
const centers = createMapCountryLabels(features, countryLabelAnchors);

const LABEL_ZOOM = 4.5; // country names appear from this zoom level

const MAP_COLOR_KEY = "evidence-map-color";
const highlightBorder = (count: number) => count > 0 ? referencePalette.gray : referencePalette.slate;

const labelCanvas = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
function textWidth(text: string, weight = 600) {
  if (!labelCanvas) return text.length * 7;
  labelCanvas.font = `${weight} 11px sans-serif`;
  return labelCanvas.measureText(text).width;
}
const labelSize = createCountryLabelIconCache((name, count) => {
  const lines: string[] = [];
  for (const word of name.split(" ")) {
    const last = lines.length - 1;
    if (last >= 0 && textWidth(`${lines[last]} ${word}`) <= 110) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  const countLine = count === undefined ? "" : `${count} ${count === 1 ? "study" : "studies"}`;
  return { lines, countLine,
    width: Math.ceil(Math.max(...lines.map(line => textWidth(line)), textWidth(countLine, 400))) + 4,
    height: (lines.length + Number(count !== undefined)) * 13 + 2 };
});
const escapeLabel = (text: string) => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const labelIcon = createCountryLabelIconCache((name, count) => {
  const size = labelSize(name, count);
  const countText = count === undefined ? "" : `<br/><span style="font-weight:400">${escapeLabel(size.countLine)}</span>`;
  return L.divIcon({
    className: "country-map-label",
    iconSize: [size.width, size.height],
    iconAnchor: [size.width / 2, size.height / 2],
    html: `<div data-country-label="${escapeLabel(name)}" style="padding:1px 2px;text-align:center;font:600 11px/13px sans-serif;color:#232326;text-shadow:0 0 3px #fff,0 0 3px #fff;pointer-events:none">${size.lines.map(escapeLabel).join("<br/>")}${countText}</div>`,
  });
});

/* ---------- Update labels after a completed pan/zoom, without duplicate zoom-end updates. ---------- */
function useViewport() {
  const map = useMap();
  const read = useCallback(() => {
    const bounds = map.getBounds();
    return { zoom: map.getZoom(), south: bounds.getSouth(), west: bounds.getWest(), north: bounds.getNorth(), east: bounds.getEast() };
  }, [map]);
  const [viewport, setViewport] = useState(read);
  const update = useCallback(() => setViewport(previous => {
    const next = read();
    return previous.zoom === next.zoom && previous.south === next.south && previous.west === next.west
      && previous.north === next.north && previous.east === next.east ? previous : next;
  }), [read]);
  useMapEvents(useMemo(() => ({ zoomend: update, moveend: update }), [update]));
  return viewport;
}

/* ---------- Zoom + reset buttons ---------- */
function Controls({ home }: { home: LatLngBounds }) {
  const map = useMap();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) L.DomEvent.disableClickPropagation(ref.current);
  }, []);

  const btn =
    "flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg font-medium text-[#30383f] shadow-md transition hover:underline";

  return (
    <div ref={ref} className="map-controls absolute right-4 top-4 z-[1000] flex flex-col gap-2">
      <button aria-label="Zoom in" className={btn} onClick={() => map.zoomIn()}>+</button>
      <button aria-label="Zoom out" className={btn} onClick={() => map.zoomOut()}>−</button>
      <button aria-label="Reset view" className={btn} onClick={() => map.fitBounds(home)}>⤢</button>
    </div>
  );
}

/* ---------- Legend ---------- */
function Legend({ levels, color, onColorChange }: { levels: MapLevel[]; color: string | null; onColorChange: (color: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);

  return (
    <div ref={ref} className="map-legend absolute bottom-4 left-4 z-[1000] rounded-xl bg-white/95 px-4 py-3 text-xs shadow-md">
      <button
        type="button"
        className="map-legend-toggle"
        aria-label={expanded ? "Hide study ranges and color controls" : "Show study ranges and color controls"}
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded(value => !value)}
      >
        {expanded ? <span>Number of studies</span> : <span className="map-legend-colors" aria-hidden="true">
          {levels.map((level) => (
            <span key={level.label} className="map-legend-swatch" style={{ backgroundColor: level.color }} />
          ))}
        </span>}
        <Icon name="chevron-down" />
      </button>
      <div id={contentId} hidden={!expanded}>
        <div className="map-legend-color">
          <MapColorPicker color={color} onChange={onColorChange} />
        </div>
        <div className="map-legend-levels">
          {levels.map((level) => (
            <div key={level.label} className="map-legend-level">
              <span className="h-3 w-5 rounded-sm" style={{ backgroundColor: level.color }} />
              <span>{level.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Region tabs ---------- */
function RegionTabs({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div
      className="map-region-tabs flex gap-1 bg-white p-1 text-sm"
      role="group"
      aria-label="Map regions"
    >
      {VIEWS.map((v) => (
        <button
          key={v}
          aria-pressed={v === view}
          onClick={() => onChange(v)}
          className={`whitespace-nowrap rounded-full px-3 py-1.5 font-medium transition ${
            v === view ? "bg-[#30383f] text-white" : "text-[#30383f] hover:underline"
          }`}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

/* ---------- zoom to the selected country, or to the chosen region ---------- */
function FlyTo({ selected, view, active }: { selected: string; view: View; active: boolean }) {
  const map = useMap();
  const previous = useRef<{ selected: string; view: View } | null>(null);
  useEffect(() => {
    if (!active) return;
    const last = previous.current;
    if (last?.selected === selected && last.view === view) return;
    previous.current = { selected, view };
    // MapContainer already fits Africa on mount. Keep its viewport when an empty search clears.
    if (!last && selected === "All" && view === "Africa") return;
    if (selected !== "All") {
      const bounds = countryBounds.get(selected);
      if (bounds) {
        map.flyToBounds(bounds, { padding: [40, 40], maxZoom: 6, duration: 0.8 });
        return;
      }
    }
    map.flyToBounds(viewBounds[view], { duration: 0.8 });
  }, [selected, view, active, map]);
  return null; // draws nothing, it only controls the map
}

function MapVisibility({ active }: { active: boolean }) {
  const map = useMap();
  const wasActive = useRef(active);
  useEffect(() => {
    if (!active) map.stop();
    else if (!wasActive.current) {
      const size = map.getSize();
      const container = map.getContainer();
      if (size.x !== container.clientWidth || size.y !== container.clientHeight) {
        map.invalidateSize({ animate: false });
      }
    }
    wasActive.current = active;
  }, [active, map]);
  return null;
}

/* ---------- Country names; counts stay in hover tooltips or the selected label. ---------- */
function CountryLabels({ counts, selected, active }: { counts: Record<string, number>; selected: string; active: boolean }) {
  const map = useMap();
  const viewport = useViewport();
  const paneName = useId();
  const pane = useRef<HTMLElement | null>(null);
  const moving = useRef(false);
  const revealFrame = useRef(0);
  const reveal = useCallback(() => {
    cancelAnimationFrame(revealFrame.current);
    // Allow viewport layout and Leaflet marker effects to finish before revealing.
    revealFrame.current = requestAnimationFrame(() => {
      revealFrame.current = requestAnimationFrame(() => {
        if (!moving.current && pane.current) pane.current.style.visibility = "";
      });
    });
  }, []);
  useMapEvents(useMemo(() => ({
    movestart: () => {
      moving.current = true;
      cancelAnimationFrame(revealFrame.current);
      if (pane.current) pane.current.style.visibility = "hidden";
    },
    moveend: () => { moving.current = false; reveal(); },
  }), [reveal]));
  useEffect(() => () => cancelAnimationFrame(revealFrame.current), []);
  const { zoom } = viewport;
  const labels = useMemo(() => {
    if (!active || (zoom < LABEL_ZOOM && selected === "All")) return [];
    const candidates = centers.flatMap(({ id, name, center: anchors }) => {
      if (zoom < LABEL_ZOOM && name !== selected) return [];
      // Prefer mainland; use an island/overseas component only when its anchor is in view.
      const center = anchors.find(anchor => isCountryLabelVisible(anchor, viewport, false));
      return center ? [{ id, name, center }] : [];
    });
    return layoutCountryLabels(candidates, selected,
      center => map.project([center.lat, center.lng], zoom),
      (name, isSelected) => labelSize(name, isSelected ? counts[name] ?? 0 : undefined));
  }, [active, zoom, viewport, selected, counts, map]);
  useLayoutEffect(() => { if (!moving.current) reveal(); }, [labels, reveal]);

  return (
    <Pane name={`country-labels-${paneName}`} ref={pane} className="country-label-pane" style={{ zIndex: 600, pointerEvents: "none" }}>
      {labels.map(({ id, name, center }) => {
        const icon = labelIcon(name, name === selected ? counts[name] ?? 0 : undefined);
        // A different visible island is a new anchor, not an animated marker move.
        return <Marker key={`${id}:${center.lat}:${center.lng}`} position={[center.lat, center.lng]} icon={icon} interactive={false} keyboard={false} />;
      })}
    </Pane>
  );
}

/* ---------- One hover owner and tooltip for the retained country layers. ---------- */
function CountryShapes({ counts, selected, active, view, styleFor, onSelect }: {
  counts: Record<string, number>;
  selected: string;
  active: boolean;
  view: View;
  styleFor: (feature?: Feature) => PathOptions;
  onSelect?: (country: string) => void;
}) {
  const map = useMap();
  const latest = useRef({ counts, selected, active, styleFor, onSelect });
  useLayoutEffect(() => {
    latest.current = { counts, selected, active, styleFor, onSelect };
  }, [counts, selected, active, styleFor, onSelect]);
  const hovered = useRef<{ feature: Feature; path: L.Path } | null>(null);
  const moving = useRef(false);
  const tooltip = useMemo(() => L.tooltip({ sticky: true, direction: "top", opacity: 1, interactive: false }), []);

  const clearHover = useCallback(() => {
    const previous = hovered.current;
    hovered.current = null;
    if (previous) {
      previous.path.setStyle(latest.current.styleFor(previous.feature));
      previous.path.getElement()?.removeAttribute("aria-describedby");
    }
    tooltip.close();
  }, [tooltip]);

  useMapEvents(useMemo(() => ({
    movestart: () => { moving.current = true; clearHover(); },
    moveend: () => { moving.current = false; clearHover(); },
    zoomstart: clearHover,
  }), [clearHover]));

  useEffect(() => {
    const container = map.getContainer();
    // SVG reordering and retained layers need a fallback when no layer mouseout arrives.
    const leaveCountry = (event: MouseEvent) => {
      if (hovered.current && event.target !== hovered.current.path.getElement()) clearHover();
    };
    container.addEventListener("mouseleave", clearHover);
    container.addEventListener("mousemove", leaveCountry, true);
    return () => {
      container.removeEventListener("mouseleave", clearHover);
      container.removeEventListener("mousemove", leaveCountry, true);
      clearHover();
    };
  }, [map, clearHover]);

  useEffect(() => { clearHover(); }, [counts, selected, active, view, styleFor, clearHover]);

  const onEachFeature = useCallback((feature: Feature, layer: Layer) => {
    if (!(layer instanceof L.Path)) return;
    const name = nameOf(feature);
    const leave = () => { if (hovered.current?.path === layer) clearHover(); };
    const show = (latlng: L.LatLng, bringToFront = true) => {
      if (!latest.current.active || moving.current) return;
      if (hovered.current?.path !== layer) {
        clearHover();
        hovered.current = { feature, path: layer };
        layer.setStyle({ weight: 2.5, color: highlightBorder(latest.current.counts[name] ?? 0) });
        // Reparenting a focused SVG path can blur it and break keyboard selection.
        if (bringToFront && layer.getElement() !== document.activeElement) layer.bringToFront();
        const content = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = name;
        const n = latest.current.counts[name] ?? 0;
        content.append(title, document.createElement("br"), `${n} ${n === 1 ? "study" : "studies"}`);
        tooltip.setContent(content);
      }
      tooltip.setLatLng(latlng).openOn(map);
      const element = tooltip.getElement();
      if (element) {
        element.style.pointerEvents = "none";
        layer.getElement()?.setAttribute("aria-describedby", element.id);
      }
    };
    const hover = (event: LeafletMouseEvent) => show(event.latlng);
    const select = () => latest.current.onSelect?.(name === latest.current.selected ? "All" : name);
    const focus = () => show(countryBounds.get(name)!.getCenter(), false);
    const keydown = (event: Event) => {
      if (!(event instanceof KeyboardEvent) || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      event.stopPropagation();
      select();
    };
    const removeKeyboardEvents = () => {
      const element = layer.getElement();
      element?.removeEventListener("focus", focus);
      element?.removeEventListener("blur", leave);
      element?.removeEventListener("keydown", keydown);
    };

    layer.on({
      add: () => {
        const element = layer.getElement();
        if (!element) return;
        element.setAttribute("data-country", name);
        element.setAttribute("role", "button");
        element.setAttribute("tabindex", "0");
        element.setAttribute("aria-label", `${name}. Select to filter studies.`);
        element.addEventListener("focus", focus);
        element.addEventListener("blur", leave);
        element.addEventListener("keydown", keydown);
      },
      remove: () => { leave(); removeKeyboardEvents(); },
      mouseover: hover,
      mousemove: hover,
      mouseout: leave,
      click: select,
    });
  }, [map, tooltip, clearHover]);

  return <GeoJSON data={mapData} style={styleFor} onEachFeature={onEachFeature} />;
}

/* ---------- The map ---------- */
type Props = {
  counts: Record<string, number>;
  studies: StudySummary[];
  studyPins: StudyPin[];
  selected?: string; // selected country ("All" = none)
  active?: boolean; // the map is retained while its empty-results section is hidden
  onSelect?: (country: string) => void;
};

function StudyMap({ counts, studies, studyPins, selected = "All", active = true, onSelect }: Props) {
  // Africa first, so the map opens exactly like before
  const [view, setView] = useState<View>("Africa");
  const [showLocations, setShowLocations] = useState(true);
  const [activePinId, setActivePinId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const pins = useMemo(() => {
    const ids = new Set(studies.map(study => study.id));
    return studyPins.filter(pin => ids.has(pin.id));
  }, [studies, studyPins]);
  const mappedStudies = pins.length;
  const mockLocations = pins.some(pin => pin.mock);
  const activePin = showLocations ? pins.find(pin => pin.id === activePinId) : undefined;
  const activeStudy = activePin ? studies.find(study => study.id === activePin.id) : undefined;
  const nearbyPins = activePin ? pins.filter(pin => pin.position[0] === activePin.position[0] && pin.position[1] === activePin.position[1]) : [];

  // Reset before committing children when the retained map becomes inactive.
  if (!active && activePinId !== null) {
    setActivePinId(null);
  }

  useEffect(() => {
    if (!activePin) return;
    cardRef.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [activePin]);
  const [mapColor, setMapColor] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const stored = window.localStorage.getItem(MAP_COLOR_KEY);
      return isMapColor(stored) ? stored : null;
    } catch { return null; }
  });
  const levels = useMemo(() => createMapLevels(mapColor), [mapColor]);

  function changeMapColor(color: string | null) {
    if (color !== null && !isMapColor(color)) return;
    setMapColor(color);
    try {
      if (color === null) window.localStorage.removeItem(MAP_COLOR_KEY);
      else window.localStorage.setItem(MAP_COLOR_KEY, color);
    } catch { /* The color picker still works when browser storage is unavailable. */ }
  }

  // dev help: dataset countries that have no shape on the map (usually a spelling difference)
  useEffect(() => {
    const missing = unmatchedMapCountries(counts, features);
    if (missing.length) console.warn("Countries in the data but not on the map:", missing);
  }, [counts]);

  const changeView = (v: View) => {
    setActivePinId(null);
    onSelect?.("All");
    setView(v);
  };

  const styleFor = useCallback((feature?: Feature): PathOptions => {
    const name = feature ? nameOf(feature) : "";
    const isSelected = name === selected;
    return {
      fillColor: studyCountColor(counts[name] ?? 0, levels),
      fillOpacity: 1,
      color: isSelected ? highlightBorder(counts[name] ?? 0) : "#ffffff",
      weight: isSelected ? 2.5 : 0.8,
    };
  }, [counts, selected, levels]);
  return (
    <div className="study-map">
      <div className="map-explorer-toolbar">
        <RegionTabs view={view} onChange={changeView} />
        <label className="map-location-toggle"><input type="checkbox" checked={showLocations} onChange={event => setShowLocations(event.target.checked)} />Study pins</label>
      </div>
      <div className="relative bg-white">
      {/* "Back" button, only visible when a country is selected */}
      {selected !== "All" && (
        <button
          onClick={() => onSelect?.("All")}
          className="absolute left-4 top-4 z-[1000] rounded-full bg-white px-4 py-2 text-sm font-medium text-[#30383f] shadow-md hover:underline"
        >
          ← {view === "All" ? "All regions" : view}
        </button>
      )}

      <MapContainer
        bounds={viewBounds.Africa}
        maxBounds={mapMaxBounds}
        maxBoundsViscosity={0.8}
        minZoom={2}
        zoomSnap={0.25}
        style={{ height: "clamp(320px, 65svh, 520px)", width: "100%", background: "var(--map-water)" }}
        zoomControl={false}
        attributionControl={true}
        scrollWheelZoom={false}
      >
        <CountryShapes counts={counts} selected={selected} active={active} view={view} styleFor={styleFor} onSelect={onSelect} />
        <CountryLabels counts={counts} selected={selected} active={active} />
        {showLocations && <StudyLocationPins pins={pins} activeId={activePin?.id ?? null} onSelect={setActivePinId} />}
        <MapVisibility active={active} />
        <FlyTo selected={selected} view={view} active={active} />
        <Controls home={viewBounds[view]} />
        <Legend levels={levels} color={mapColor} onColorChange={changeMapColor} />
      </MapContainer>
      </div>
      <div className="map-evidence-caption" role="status"><span>{mappedStudies} of {studies.length.toLocaleString("en-US")} studies have coordinates</span><span>{mockLocations ? "Preview includes illustrative locations" : mappedStudies ? "Select a pin to explore the research" : "No mapped locations in this view"}</span></div>
      {activePin && activeStudy && <div ref={cardRef}><StudyMapCard study={activeStudy} pin={activePin} nearby={nearbyPins} onSelect={setActivePinId} onClose={() => setActivePinId(null)} /></div>}
    </div>
  );
}

export default memo(StudyMap);
