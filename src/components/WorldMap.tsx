import { useEffect, useMemo, useRef, useState } from "react";
import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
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
  center: [number, number];
  area: number;
}

export function WorldMap({ engine, state, selectedTag, mode, onMode, onSelect, conflictTags, hideToolbar, blocColors }: Props) {
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; alpha3: string | null; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 1440, h: 900 });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !hideToolbar) return;
    const update = () => {
      const r = svg.getBoundingClientRect();
      if (r.width && r.height) setSize({ w: r.width, h: r.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [hideToolbar]);
  const [hover, setHover] = useState<{ x: number; y: number; alpha3: string | null; name: string } | null>(null);

  const shapes = useMemo(() => {
    const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
    const fc = feature(topo, topo.objects.countries);
    const features = hideToolbar ? fc.features.filter((f) => f.properties?.name !== "Antarctica") : fc.features;
    const projection = geoNaturalEarth1().fitExtent(
      [[4, 4], [956, hideToolbar ? 496 : 496]],
      { type: "FeatureCollection", features },
    );
    if (!hideToolbar) projection.fitSize([960, 500], fc);
    const path = geoPath(projection);
    return fc.features.map((f, i) => {
      const name = f.properties?.name ?? "Unknown";
      const center = path.centroid(f);
      return {
        key: String(f.id ?? name) + "-" + i,
        name,
        alpha3: alpha3ForFeature(f.id as string | number | undefined, name),
        d: path(f) ?? "",
        center: [Number.isFinite(center[0]) ? center[0] : 0, Number.isFinite(center[1]) ? center[1] : 0] as [number, number],
        area: path.area(f),
      } satisfies Shape;
    });
  }, [hideToolbar]);

  const grid = useMemo(() => {
    if (!hideToolbar) return "";
    const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
    const fc = feature(topo, topo.objects.countries);
    const features = fc.features.filter((f) => f.properties?.name !== "Antarctica");
    const projection = geoNaturalEarth1().fitExtent([[4, 4], [956, 496]], { type: "FeatureCollection", features });
    return geoPath(projection)(geoGraticule10()) ?? "";
  }, [hideToolbar]);

  function ownerOf(alpha3: string | null): string | null {
    if (!alpha3) return null;
    const region = state.regions[alpha3];
    if (region) return region.ownerTag;
    if (state.countries[alpha3]) return alpha3;
    return null;
  }

  function fillFor(alpha3: string | null): string {
    const owner = ownerOf(alpha3);
    if (!owner) return hideToolbar ? "#354657" : "#243140";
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

  const centerY = 250;
  function zoomBy(factor: number) {
    setView((v) => {
      const k = Math.min(8, Math.max(1, v.k * factor));
      if (!hideToolbar) return { ...v, k };
      if (k === 1) return { x: 0, y: 0, k: 1 };
      const ratio = k / v.k;
      return { k, x: 480 - (480 - v.x) * ratio, y: centerY - (centerY - v.y) * ratio };
    });
  }

  function onWheel(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.12 : 0.89);
  }

  const frame = (() => {
    if (!hideToolbar) return { x: 0, y: 0, w: 960, h: 500 };
    const aspect = size.w / size.h;
    // The projected world occupies the full width and is centered in the original frame.
    const contentH = 430;
    if (960 / contentH > aspect) {
      const h = 960 / aspect;
      return { x: 0, y: centerY - h / 2, w: 960, h };
    }
    const w = contentH * aspect;
    return { x: 480 - w / 2, y: centerY - contentH / 2, w, h: contentH };
  })();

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
        ref={svgRef}
        viewBox={frame.x + " " + frame.y + " " + frame.w + " " + frame.h}
        preserveAspectRatio={hideToolbar ? "xMidYMid meet" : undefined}
        aria-label="World map"
        onWheel={onWheel}
        onPointerDown={(e) => {
          if (hideToolbar && !e.isPrimary) return;
          (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
          const target = (e.target as Element).closest("path[data-alpha3]");
          let alpha3 = target?.getAttribute("data-alpha3") ?? null;
          // Small countries are only a few pixels wide on a phone.
          const directOwner = ownerOf(alpha3);
          if (hideToolbar && e.pointerType === "touch" && !(directOwner && state.countries[directOwner])) {
            search: for (const radius of [4, 8, 12]) {
              for (let i = 0; i < 12; i++) {
                const angle = (i * Math.PI) / 6;
                const hit = document.elementFromPoint(e.clientX + Math.cos(angle) * radius, e.clientY + Math.sin(angle) * radius);
                if (!hit || !e.currentTarget.contains(hit)) continue;
                const nearby = hit.closest("path[data-alpha3]")?.getAttribute("data-alpha3") ?? null;
                const owner = ownerOf(nearby);
                if (owner && state.countries[owner]) {
                  alpha3 = nearby;
                  break search;
                }
              }
            }
          }
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, alpha3, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.hypot(dx, dy) > 5) d.moved = true;
          const scale = hideToolbar ? (e.currentTarget.getScreenCTM()?.a || 1) : 1;
          setView((v) => ({ ...v, x: d.vx + dx / scale, y: d.vy + dy / scale }));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (hideToolbar && d && !d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 5) {
            const owner = ownerOf(d.alpha3);
            if (owner && state.countries[owner]) onSelect(owner);
          }
        }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {hideToolbar && <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} fill="#102536" />}
        <g transform={"translate(" + view.x + " " + view.y + ") scale(" + view.k + ")"}>
          {hideToolbar && <path d={grid} fill="none" stroke="#1d3547" strokeWidth={0.6} pointerEvents="none" />}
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
                data-alpha3={shape.alpha3 ?? undefined}
                fill={fillFor(shape.alpha3)}
                stroke={selected ? "#f0d59a" : pending ? "#f0d59a" : atWar ? "#f0a090" : hideToolbar ? "#1b2b39" : "#0b1218"}
                strokeWidth={selected ? 1.8 : pending || atWar ? 1.1 : 0.4}
                opacity={modeled || hideToolbar ? 1 : 0.72}
                vectorEffect={hideToolbar ? "non-scaling-stroke" : undefined}
                onClick={() => { if (!hideToolbar && owner && state.countries[owner]) onSelect(owner); }}
                onPointerLeave={() => { if (hideToolbar) setHover(null); }}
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
          {hideToolbar && shapes.map((shape) => {
            const owner = ownerOf(shape.alpha3);
            if (!owner || !state.countries[owner]) return null;
            const c = state.countries[owner]!;
            const major = shape.area > 1800;
            if (!major && view.k < 2) return null;
            if (shape.area * view.k * view.k < 180) return null;
            const font = (size.w < 700 ? 17 : 10) / view.k;
            return (
              <text key={"label-" + shape.key} className="vn-map-label" x={shape.center[0]} y={shape.center[1]}
                textAnchor="middle" dominantBaseline="middle" fontSize={font} pointerEvents="none">
                {size.w < 700 && view.k < 2 ? owner : shape.alpha3 === owner ? c.name : owner}
              </text>
            );
          })}
        </g>
      </svg>
      {hover && (
        <div className="tooltip" style={hideToolbar ? {
          left: Math.max(4, Math.min(hover.x, size.w - 230)),
          top: Math.max(4, Math.min(hover.y, size.h - 150)),
        } : { left: hover.x, top: hover.y }}>
          <strong>{hoverCountry?.name ?? hover.name}</strong>
          {hideToolbar ? (
            hoverCountry ? (
              <>
                <div className="muted">{ideologyLabel(hoverCountry.ideology)}</div>
                <div>Leader: {hoverCountry.leader || "None"}</div>
                {hoverCountry.factionId && (state.factions[hoverCountry.factionId]?.memberTags.length ?? 0) >= 2 && (
                  <div>Bloc: {state.factions[hoverCountry.factionId]?.name}</div>
                )}
                {conflictTags?.includes(hoverCountry.tag) && <div>At war</div>}
              </>
            ) : <div className="muted">This country has no story in this campaign.</div>
          ) : (
            <>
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
            </>
          )}
        </div>
      )}
      {mode !== "political" && (
        <div className="map-legend">
          {hideToolbar && mode === "ideology" && [...new Set(Object.values(state.countries).map((c) => c.ideology))].sort().map((id) => (
            <span key={id}><i style={{ background: ideologyColor(id) }} />{ideologyLabel(id)}</span>
          ))}
          {hideToolbar && mode === "factions" && (
            <>
              {Object.values(state.factions).filter((f) => f.memberTags.length >= 2).map((f) => (
                <span key={f.id}><i style={{ background: blocColors?.[f.id] ?? FACTION_COLORS[f.id] ?? "#c2a15a" }} />{f.name}</span>
              ))}
              <span><i style={{ background: "#4a5562" }} />No bloc</span>
            </>
          )}
          {!hideToolbar && (
            <>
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
      {hideToolbar && (
        <div className="vn-mapzoom" role="group" aria-label="Map zoom">
          <button aria-label="Zoom in" title="Zoom in" disabled={view.k >= 8} onClick={() => zoomBy(1.5)}>+</button>
          <button aria-label="Zoom out" title="Zoom out" disabled={view.k <= 1} onClick={() => zoomBy(1 / 1.5)}>−</button>
          <button aria-label="Show whole world" title="Show whole world" onClick={() => setView({ x: 0, y: 0, k: 1 })}>World</button>
        </div>
      )}
    </div>
  );
}
