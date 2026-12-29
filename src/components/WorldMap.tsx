import { useMemo, useRef, useState } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import type { SimulationEngine } from "../engine/engine";
import type { WorldState } from "../engine/state";
import { alpha3ForFeature } from "../data/iso";
import { FACTION_COLORS, ideologyColor, ideologyLabel } from "../ui/ideologies";

export type MapMode = "political" | "ideology" | "factions" | "wars";

interface Props {
  engine: SimulationEngine;
  state: WorldState;
  selectedTag: string | null;
  mode: MapMode;
  onMode: (mode: MapMode) => void;
  onSelect: (tag: string) => void;
  /** Countries with an active backed conflict, outlined on the map. */
  conflictTags?: string[];
  /** Hide the built-in mode toolbar when the shell draws its own. */
  hideToolbar?: boolean;
  blocColors?: Record<string, string>;
}

interface Shape {
  key: string;
  name: string;
  alpha3: string | null;
  d: string;
}

export function WorldMap({ engine, state, selectedTag, mode, onMode, onSelect, conflictTags, hideToolbar, blocColors }: Props) {
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; alpha3: string | null; name: string } | null>(null);

  const shapes = useMemo(() => {
    const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
    const fc = feature(topo, topo.objects.countries);
    const projection = geoNaturalEarth1().fitSize([960, 500], fc);
    const path = geoPath(projection);
    return fc.features.map((f, i) => {
      const name = f.properties?.name ?? "Unknown";
      return {
        key: String(f.id ?? name) + "-" + i,
        name,
        alpha3: alpha3ForFeature(f.id as string | number | undefined, name),
        d: path(f) ?? "",
      } satisfies Shape;
    });
  }, []);

  function ownerOf(alpha3: string | null): string | null {
    if (!alpha3) return null;
    const region = state.regions[alpha3];
    if (region) return region.ownerTag;
    if (state.countries[alpha3]) return alpha3;
    return null;
  }

  function fillFor(alpha3: string | null): string {
    const owner = ownerOf(alpha3);
    if (!owner) return "#243140";
    const country = state.countries[owner];
    if (!country) return "#243140";
    if (mode === "political") return country.color;
    if (mode === "ideology") return ideologyColor(country.ideology);
    if (mode === "factions") {
      if (!country.factionId) return "#4a5562";
      return blocColors?.[country.factionId] ?? FACTION_COLORS[country.factionId] ?? "#c2a15a";
    }
    const atWar = state.wars.some((w) => w.a === owner || w.b === owner) || !!conflictTags?.includes(owner);
    return atWar ? "#c4513c" : "#3d5166";
  }

  function onWheel(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setView((v) => ({ ...v, k: Math.min(8, Math.max(1, v.k * factor)) }));
  }

  const hoverOwner = hover ? ownerOf(hover.alpha3) : null;
  const hoverCountry = hoverOwner ? state.countries[hoverOwner] : null;
  const hoverFocus = hoverCountry?.activeFocus;
  const hoverFocusNode = hoverFocus ? engine.focusesOf(hoverOwner!).find((f) => f.id === hoverFocus.id) : null;

  return (
    <div className="map-wrap">
      {!hideToolbar && <div className="map-toolbar">
        {(["political", "ideology", "factions", "wars"] as MapMode[]).map((m) => (
          <button key={m} className={mode === m ? "active" : ""} onClick={() => onMode(m)}>
            {m === "political" ? "Political" : m === "ideology" ? "Ideology" : m === "factions" ? "Factions" : "Wars"}
          </button>
        ))}
        <button onClick={() => setView({ x: 0, y: 0, k: 1 })}>Reset View</button>
      </div>}
      <svg
        className="world-map"
        viewBox="0 0 960 500"
        preserveAspectRatio={hideToolbar ? "xMidYMid slice" : undefined}
        onWheel={onWheel}
        onPointerDown={(e) => {
          (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          const dy = e.clientY - drag.current.y;
          setView((v) => ({ ...v, x: drag.current!.vx + dx, y: drag.current!.vy + dy }));
        }}
        onPointerUp={() => { drag.current = null; }}
      >
        <g transform={"translate(" + view.x + " " + view.y + ") scale(" + view.k + ")"}>
          {shapes.map((shape) => {
            const owner = ownerOf(shape.alpha3);
            const modeled = !!owner && !!state.countries[owner];
            const selected = !!owner && owner === selectedTag;
            const atWar = !!owner && (state.wars.some((w) => w.a === owner || w.b === owner) || !!conflictTags?.includes(owner));
            const pending = !!owner && state.pending.some((p) => p.kind === "event" && (p.tag === owner || p.tag === null));
            return (
              <path
                key={shape.key}
                d={shape.d}
                fill={fillFor(shape.alpha3)}
                stroke={selected ? "#f0d59a" : pending ? "#f0d59a" : atWar ? "#f0a090" : "#0b1218"}
                strokeWidth={selected ? 1.8 : pending || atWar ? 1.1 : 0.4}
                opacity={modeled ? 1 : 0.72}
                onClick={() => { if (owner && state.countries[owner]) onSelect(owner); }}
                onMouseMove={(e) => {
                  const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setHover({ x: e.clientX - rect.left + 12, y: e.clientY - rect.top + 12, alpha3: shape.alpha3, name: shape.name });
                }}
                onMouseLeave={() => setHover(null)}
              >
                <title>{shape.name}</title>
              </path>
            );
          })}
        </g>
      </svg>
      {hover && (
        <div className="tooltip" style={{ left: hover.x, top: hover.y }}>
          <strong>{hoverCountry?.name ?? hover.name}</strong>
          <div className="muted">{hover.alpha3 ?? "Unmapped"}{hoverOwner ? " · owner " + hoverOwner : " · unmodeled"}</div>
          {hoverCountry && (
            <>
              <div>Ideology: {hoverCountry.ideology}</div>
              <div>Leader: {hoverCountry.leader || "None"}</div>
              <div>Faction: {hoverCountry.factionId ? (state.factions[hoverCountry.factionId]?.name ?? hoverCountry.factionId) : "None"}</div>
              <div>
                Focus: {hoverFocusNode ? hoverFocusNode.name + " (" + Math.max(0, hoverFocus!.remaining) + " left)" : "None"}
              </div>
              {state.wars.some((w) => w.a === hoverOwner || w.b === hoverOwner) && <div>At war</div>}
              {state.pending.some((p) => p.kind === "event" && (p.tag === hoverOwner || p.tag === null)) && <div>Pending event</div>}
            </>
          )}
        </div>
      )}
      {mode !== "political" && (
        <div className="map-legend">
          {mode === "ideology" && Object.values(state.countries).map((c) => (
            <span key={c.tag}><i style={{ background: ideologyColor(c.ideology) }} />{c.tag}: {ideologyLabel(c.ideology)}</span>
          ))}
          {mode === "factions" && (
            <>
              {Object.values(state.factions).map((f) => (
                <span key={f.id}><i style={{ background: FACTION_COLORS[f.id] ?? "#c2a15a" }} />{f.name}</span>
              ))}
              <span><i style={{ background: "#4a5562" }} />No faction</span>
            </>
          )}
          {mode === "wars" && (
            <>
              <span><i style={{ background: "#c4513c" }} />At war</span>
              <span><i style={{ background: "#3d5166" }} />At peace</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
