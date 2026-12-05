"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { referencePalette } from "@/lib/referencePalette";
import { DEFAULT_MAP_COLOR, isMapColor } from "@/lib/mapColorScale";
import Icon from "@/components/Icon";

const colors = [
  ["Deep teal", referencePalette.deepTeal], ["Turquoise", referencePalette.turquoise],
  ["Aqua", referencePalette.aqua], ["Blue", referencePalette.blue],
  ["Violet", referencePalette.violet], ["Periwinkle", referencePalette.periwinkle],
  ["Lavender", referencePalette.lavender], ["Cyan", referencePalette.cyan],
] as const;

export default function MapColorPicker({ color, onChange }: { color: string | null; onChange: (color: string | null) => void }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const swatches = useRef<(HTMLButtonElement | null)[]>([]);
  const [open, setOpen] = useState(false);
  const current = (color ?? DEFAULT_MAP_COLOR).toLowerCase();
  const [hex, setHex] = useState(current);
  const custom = hex.startsWith("#") ? hex : `#${hex}`;
  const valid = isMapColor(custom);
  const selected = colors.findIndex(([, value]) => value === current);

  const position = useCallback(() => {
    if (!trigger.current || !popover.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const { width, height } = popover.current.getBoundingClientRect();
    const above = anchor.top - height - 8;
    popover.current.style.left = `${Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12))}px`;
    popover.current.style.top = `${Math.max(12, Math.min(above >= 12 ? above : anchor.bottom + 8, window.innerHeight - height - 12))}px`;
  }, []);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => { window.removeEventListener("resize", position); window.removeEventListener("scroll", position, true); };
  }, [open, position]);

  function choose(value: string) { onChange(value); setHex(value); }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const directions: Record<string, number | undefined> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 };
    const offset = directions[event.key];
    if (offset === undefined && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? colors.length - 1 : (index + offset! + colors.length) % colors.length;
    choose(colors[next][1]); swatches.current[next]?.focus();
  }

  return <>
    <button ref={trigger} type="button" className="map-color-trigger" popoverTarget={id}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={id}>
      <span className="map-color-current" style={{ backgroundColor: current }} aria-hidden="true" />
      <span>Map color</span><Icon name="chevron-down" />
    </button>
    <div ref={popover} id={id} popover="auto" className="map-color-popover" role="dialog" aria-labelledby={`${id}-title`}
      onKeyDown={event => event.stopPropagation()} onToggle={event => {
        const visible = event.newState === "open";
        setOpen(visible);
        if (visible) { setHex(current); position(); swatches.current[Math.max(0, selected)]?.focus({ preventScroll: true }); }
      }}>
      <div className="map-color-popover-heading"><strong id={`${id}-title`}>Map color</strong>
        <button type="button" className="map-color-close" aria-label="Close map color options" onClick={() => { popover.current?.hidePopover(); trigger.current?.focus(); }}>×</button>
      </div>
      <div className="map-color-swatches" role="radiogroup" aria-label="Website palette">
        {colors.map(([name, value], index) => <button key={value} ref={element => { swatches.current[index] = element; }}
          type="button" role="radio" className="map-color-swatch" aria-label={`${name} ${value.toUpperCase()}`}
          aria-checked={value === current} tabIndex={index === Math.max(0, selected) ? 0 : -1}
          title={name} onClick={() => choose(value)} onKeyDown={event => navigate(event, index)}>
          <span style={{ backgroundColor: value }} />{value === current && <span className="map-color-check" aria-hidden="true">✓</span>}
        </button>)}
      </div>
      <form className="map-color-custom" onSubmit={event => { event.preventDefault(); if (valid) choose(custom.toLowerCase()); }}>
        <label htmlFor={`${id}-hex`}>Custom HEX color</label>
        <div><input id={`${id}-hex`} value={hex} maxLength={7} spellCheck={false} autoComplete="off"
          aria-invalid={!valid} aria-describedby={`${id}-help`} onChange={event => setHex(event.target.value)} />
          <button type="submit" disabled={!valid}>Apply</button></div>
        <span id={`${id}-help`}>Use six digits, for example #008E99.</span>
      </form>
      <button type="button" className="map-color-default" disabled={color === null} onClick={() => { onChange(null); setHex(DEFAULT_MAP_COLOR); }}>Reset to default</button>
    </div>
  </>;
}
