import { useMemo, useRef, useState } from "react";
import type { FocusNode } from "../schema/types";
import type { SimulationEngine } from "../engine/engine";
import type { CountryState } from "../engine/state";
import { summarizeEffects } from "../ui/effects";

type Status = "Completed" | "Active" | "Available" | "Locked" | "Bypassed" | "Excluded";

const STATUS_COLOR: Record<Status, string> = {
  Completed: "#6fbf8a",
  Active: "#d7b56d",
  Available: "#7eb0e0",
  Locked: "#6d7c8d",
  Bypassed: "#b7a0e0",
  Excluded: "#c46b62",
};

interface Props {
  engine: SimulationEngine;
  tag: string;
  country: CountryState;
  playerMode: boolean;
  onStart: (focusId: string) => void;
  onExpand?: () => void;
}

const CELL_W = 196;
const CELL_H = 118;
const NODE_W = 180;
const NODE_H = 96;

function displayIcon(icon?: string) {
  if (!icon || icon.startsWith("GFX_")) return "◆";
  return icon;
}

export function FocusTreeViewer({ engine, tag, country, playerMode, onStart, onExpand }: Props) {
  const focuses = engine.focusesOf(tag);
  const available = new Set(engine.getAvailableFocuses(tag).map((f) => f.id));
  const [selectedId, setSelectedId] = useState<string | null>(focuses[0]?.id ?? null);
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const bounds = useMemo(() => {
    const xs = focuses.map((f) => f.x);
    const ys = focuses.map((f) => f.y);
    return {
      minX: xs.length ? Math.min(...xs) : 0,
      minY: ys.length ? Math.min(...ys) : 0,
      maxX: Math.max(1, ...xs),
      maxY: Math.max(1, ...ys),
    };
  }, [focuses]);

  function statusOf(focus: FocusNode): Status {
    if (country.bypassedFocuses.includes(focus.id)) return "Bypassed";
    if (country.completedFocuses.includes(focus.id)) return "Completed";
    if (country.activeFocus?.id === focus.id) return "Active";
    const excluded = (focus.mutuallyExclusive ?? []).some((id) => country.completedFocuses.includes(id) || country.activeFocus?.id === id)
      || focuses.some((other) => other.mutuallyExclusive?.includes(focus.id) && (country.completedFocuses.includes(other.id) || country.activeFocus?.id === other.id));
    if (excluded) return "Excluded";
    if (available.has(focus.id)) return "Available";
    return "Locked";
  }

  function pos(focus: FocusNode) {
    return {
      x: (focus.x - bounds.minX) * CELL_W + 16,
      y: (focus.y - bounds.minY) * CELL_H + 16,
    };
  }

  const width = (bounds.maxX - bounds.minX + 1) * CELL_W + 32;
  const height = (bounds.maxY - bounds.minY + 1) * CELL_H + 32;
  const selected = focuses.find((f) => f.id === selectedId) ?? null;
  const selectedStatus = selected ? statusOf(selected) : null;

  const links: { x1: number; y1: number; x2: number; y2: number; kind: "and" | "or" | "mutex" }[] = [];
  for (const focus of focuses) {
    const to = pos(focus);
    for (const group of focus.prereqs) {
      for (const preId of group) {
        const pre = focuses.find((f) => f.id === preId);
        if (!pre) continue;
        const from = pos(pre);
        links.push({
          x1: from.x + NODE_W / 2,
          y1: from.y + NODE_H,
          x2: to.x + NODE_W / 2,
          y2: to.y,
          kind: group.length > 1 ? "or" : "and",
        });
      }
    }
    for (const otherId of focus.mutuallyExclusive ?? []) {
      if (focus.id > otherId) continue;
      const other = focuses.find((f) => f.id === otherId);
      if (!other) continue;
      const b = pos(other);
      links.push({
        x1: to.x + NODE_W / 2,
        y1: to.y + NODE_H / 2,
        x2: b.x + NODE_W / 2,
        y2: b.y + NODE_H / 2,
        kind: "mutex",
      });
    }
  }

  return (
    <div className="focus-shell">
      <div className="tabs">
        <button onClick={() => setZoom((z) => Math.max(0.6, z - 0.1))}>-</button>
        <button onClick={() => setZoom((z) => Math.min(1.8, z + 0.1))}>+</button>
        <button onClick={() => {
          const box = scrollRef.current;
          if (!box) return;
          const next = Math.min(1.8, Math.max(0.35, Math.min((box.clientWidth - 8) / width, (box.clientHeight - 8) / height)));
          setZoom(next);
        }}>Fit</button>
        {onExpand && <button onClick={onExpand}>Expand</button>}
        <span className="muted">Solid: prerequisite. Gold dashed: OR group. Red dashed: mutually exclusive.</span>
      </div>
      <div className="focus-scroll" ref={scrollRef}>
        <svg width={width * zoom} height={height * zoom} viewBox={"0 0 " + width + " " + height}>
          {links.map((link, i) => (
            <line
              key={i}
              x1={link.x1}
              y1={link.y1}
              x2={link.x2}
              y2={link.y2}
              stroke={link.kind === "mutex" ? "#c46b62" : link.kind === "or" ? "#d7b56d" : "#8aa0b8"}
              strokeWidth={link.kind === "mutex" ? 1.6 : 1.4}
              strokeDasharray={link.kind === "and" ? undefined : "5 4"}
            />
          ))}
          {focuses.map((focus) => {
            const p = pos(focus);
            const status = statusOf(focus);
            const active = country.activeFocus?.id === focus.id;
            const duration = Math.max(1, engine.state.visualNovel ? engine.focusDuration(focus) : focus.durationTicks);
            const progress = active && country.activeFocus ? 1 - country.activeFocus.remaining / duration : status === "Completed" || status === "Bypassed" ? 1 : 0;
            return (
              <g key={focus.id} className="focus-node" transform={"translate(" + p.x + " " + p.y + ")"} onClick={() => setSelectedId(focus.id)}>
                <rect width={NODE_W} height={NODE_H} rx={8} fill="#182433" stroke={selectedId === focus.id ? "#f0d59a" : STATUS_COLOR[status]} strokeWidth={selectedId === focus.id ? 2.4 : 1.4} />
                <rect x={0} y={0} width={6} height={NODE_H} rx={3} fill={STATUS_COLOR[status]} />
                <text x={14} y={24} fontSize={18}>{displayIcon(focus.icon)}</text>
                <foreignObject x={36} y={6} width={NODE_W - 44} height={46}>
                  <div className="focus-title">{focus.name}</div>
                </foreignObject>
                <text x={14} y={66} fill={STATUS_COLOR[status]} fontSize={11}>{status}</text>
                <text x={118} y={66} fill="#93a4b8" fontSize={11}>{engine.state.visualNovel ? engine.focusDuration(focus) * (engine.state.tickUnit === "week" ? 7 : 1) : focus.durationTicks} {engine.state.visualNovel ? "days" : "ticks"}</text>
                <rect x={14} y={78} width={NODE_W - 28} height={6} rx={3} fill="#0c1218" />
                <rect x={14} y={78} width={(NODE_W - 28) * Math.max(0, Math.min(1, progress))} height={6} rx={3} fill="#d7b56d" />
              </g>
            );
          })}
        </svg>
      </div>
      {selected && selectedStatus && (
        <div className="detail">
          <div className="row">
            <strong>{displayIcon(selected.icon)} {selected.name}</strong>
            <span style={{ color: STATUS_COLOR[selectedStatus] }}>{selectedStatus}</span>
          </div>
          <p>{selected.description}</p>
          <div className="muted">Prerequisites: {selected.prereqs.length === 0 ? "None" : selected.prereqs.map((g) => g.map((id) => engine.state.visualNovel ? (focuses.find((f) => f.id === id)?.name ?? id) : id).join(" or ")).join(" and ")}</div>
          <div>Effects:</div>
          <ul>{summarizeEffects(selected.effects).map((line) => <li key={line}>{line}</li>)}</ul>
          {playerMode && selectedStatus === "Available" && !country.activeFocus && (
            <button className="primary" onClick={() => onStart(selected.id)}>Start Focus</button>
          )}
        </div>
      )}
    </div>
  );
}
