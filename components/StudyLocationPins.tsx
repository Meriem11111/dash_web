"use client";

import { CircleMarker, Pane, useMap } from "react-leaflet";
import type { StudyPin } from "@/lib/studyLocations";
import { referencePalette } from "@/lib/referencePalette";

export default function StudyLocationPins({ pins, activeId, onSelect }: {
  pins: StudyPin[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const map = useMap();

  function select(id: string) {
    map.eachLayer(layer => { if (layer.getTooltip()) layer.closeTooltip(); });
    onSelect(id);
  }

  return <Pane name="study-pins" style={{ zIndex: 625 }}>
    {pins.map(pin => <CircleMarker
      key={pin.id}
      center={pin.position}
      className="study-location-circle"
      radius={pin.id === activeId ? 8 : 6}
      pathOptions={{ fillColor: pin.id === activeId ? referencePalette.periwinkle : referencePalette.deepTeal, color: referencePalette.gray, weight: pin.id === activeId ? 3 : 2, fillOpacity: 1, opacity: 1 }}
      bubblingMouseEvents={false}
      ref={layer => {
        layer?.getElement()?.setAttribute("aria-pressed", String(pin.id === activeId));
        if (pin.id === activeId) layer?.bringToFront();
      }}
      eventHandlers={{
        click() { select(pin.id); },
        add(event) {
          const layer = event.target;
          const element = layer.getElement();
          if (!element) return;
          element.setAttribute("tabindex", "0");
          element.setAttribute("role", "button");
          element.setAttribute("aria-label", `${pin.title} · ${pin.country}`);
          element.setAttribute("aria-pressed", String(pin.id === activeId));
          element.addEventListener("keydown", (event: Event) => {
            if (!(event instanceof KeyboardEvent) || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            event.stopPropagation();
            select(pin.id);
          });
        },
      }}
    />)}
  </Pane>;
}
