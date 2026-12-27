import { useState } from "react";
import type { SimulationEngine } from "../engine/engine";
import type { WorldState } from "../engine/state";
import { FocusTreeViewer } from "./FocusTreeViewer";

type Tab = "focus" | "decisions" | "state";

interface Props {
  engine: SimulationEngine;
  state: WorldState;
  tag: string | null;
  onStartFocus: (id: string) => void;
  onEnact: (id: string) => void;
  onExpandFocus: () => void;
}

export function CountryPanel({ engine, state, tag, onStartFocus, onEnact, onExpandFocus }: Props) {
  const [tab, setTab] = useState<Tab>("focus");
  if (!tag || !state.countries[tag]) {
    return <aside className="side"><div className="country-head"><strong>Select a country</strong><p className="muted">Click a modeled country on the map.</p></div></aside>;
  }
  const country = state.countries[tag]!;
  const playerMode = state.playerTag === tag;
  const wars = state.wars.filter((w) => w.a === tag || w.b === tag).map((w) => (w.a === tag ? w.b : w.a));
  const decisions = engine.decisionsOf(tag);
  const available = new Set(engine.getAvailableDecisions(tag).map((d) => d.id));

  return (
    <aside className="side">
      <div className="country-head">
        <div className="country-title">
          <span className="swatch" style={{ background: country.color }} />
          <strong>{country.name}</strong>
          <span className="muted">{country.tag}</span>
        </div>
        <div className="meta">Leader: {country.leader || "None"}</div>
        <div className="meta">Ideology: {country.ideology}</div>
        <div className="meta">Faction: {country.factionId ? (state.factions[country.factionId]?.name ?? country.factionId) : "None"}</div>
        <div className="meta">Wars: {wars.length ? wars.join(", ") : "None"}</div>
        <div className="chips">
          {country.moduleIds.map((id) => <span className="chip" key={id}>{id}</span>)}
        </div>
      </div>
      <div className="tabs">
        <button className={tab === "focus" ? "active" : ""} onClick={() => setTab("focus")}>Focus Tree</button>
        <button className={tab === "decisions" ? "active" : ""} onClick={() => setTab("decisions")}>Decisions</button>
        <button className={tab === "state" ? "active" : ""} onClick={() => setTab("state")}>State</button>
      </div>
      <div className="panel-body">
        {tab === "focus" && (
          <FocusTreeViewer
            engine={engine}
            tag={tag}
            country={country}
            playerMode={playerMode}
            onStart={onStartFocus}
            onExpand={onExpandFocus}
          />
        )}
        {tab === "decisions" && (
          <div>
            {decisions.map((decision) => {
              const active = country.activeDecisions.find((d) => d.id === decision.id);
              const cooldown = country.decisionCooldowns[decision.id] ?? 0;
              const duration = decision.durationTicks ?? 0;
              const progress = active && duration > 0 ? 1 - active.remaining / duration : 0;
              return (
                <div className="decision" key={decision.id}>
                  <div className="row">
                    <strong>{decision.name}</strong>
                    <span className="muted">{decision.category}</span>
                  </div>
                  <p className="muted">{decision.description}</p>
                  {decision.costVar && <div className="muted">Cost: {decision.cost ?? 0} {decision.costVar}</div>}
                  {active && (
                    <>
                      <div>Active mission, {active.remaining} ticks left</div>
                      <div className="bar"><span style={{ width: Math.round(progress * 100) + "%" }} /></div>
                    </>
                  )}
                  {cooldown > 0 && <span className="chip">Cooldown {cooldown}</span>}
                  {playerMode && available.has(decision.id) && (
                    <button className="primary" onClick={() => onEnact(decision.id)}>Enact</button>
                  )}
                  {!available.has(decision.id) && !active && cooldown <= 0 && <span className="muted">Unavailable</span>}
                </div>
              );
            })}
          </div>
        )}
        {tab === "state" && (
          <div>
            <h3>Variables</h3>
            {Object.entries(country.vars).map(([k, v]) => <div key={k}>{k}: {v}</div>)}
            <h3>Flags</h3>
            <div className="chips">{country.flags.length ? country.flags.map((f) => <span className="chip" key={f}>{f}</span>) : <span className="muted">None</span>}</div>
            <h3>Opinions</h3>
            {Object.keys(country.opinions).length === 0 && <div className="muted">None</div>}
            {Object.entries(country.opinions).map(([k, v]) => <div key={k}>{k}: {v}</div>)}
          </div>
        )}
      </div>
    </aside>
  );
}
