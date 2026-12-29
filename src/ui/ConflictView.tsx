import type { WorldState } from "../engine/state";
import type { BackedConflict, DrawEntrant, DrawResult } from "../engine/visualNovelTypes";
import { AREAS, entrantsOf, FAMILY_INFO } from "../engine/visualNovel";
import { ideologyLabel } from "./ideologies";

export const countryName = (s: WorldState, tag: string | null | undefined) =>
  (tag && s.countries[tag]?.name) || tag || "Unknown";

const pct = (w: number, total: number) => (total > 0 ? Math.round((w * 100) / total) : 0);

function entrantName(s: WorldState, c: BackedConflict, e: DrawEntrant): string {
  const f = c.factions.find((x) => x.id === e.factionId);
  if (e.backer) return countryName(s, e.backer) + " backing the " + (f?.name ?? e.factionId);
  return (f?.name ?? e.label) + " on its own";
}

function DrawView({ state, conflict, draw }: { state: WorldState; conflict: BackedConflict; draw: DrawResult }) {
  let acc = 0;
  const winner = draw.entrants.find((e) => e.id === draw.winnerId);
  return (
    <div className="vn-draw">
      <strong>The lot is drawn</strong>
      <div className="vn-lot" aria-label="Weighted draw">
        {draw.entrants.map((e) => {
          const f = conflict.factions.find((x) => x.id === e.factionId);
          const color = f ? FAMILY_INFO[f.family].color : "#888";
          const el = <div key={e.id} title={entrantName(state, conflict, e)} style={{ width: pct(e.weight, draw.total) + "%", background: color, opacity: e.id === draw.winnerId ? 1 : 0.55 }} />;
          acc += e.weight;
          return el;
        })}
        <div className="marker" style={{ left: ((draw.roll - 0.5) * 100) / Math.max(1, draw.total) + "%" }} />
      </div>
      <div>
        The draw landed on {draw.roll} of {draw.total}. {winner ? entrantName(state, conflict, winner) : "An entrant"} won.
      </div>
      <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
        {draw.entrants.map((e) => (
          <li key={e.id} style={e.id === draw.winnerId ? { color: "var(--gold-2)" } : undefined}>
            {entrantName(state, conflict, e)}: weight {e.weight} ({pct(e.weight, draw.total)}%)
          </li>
        ))}
      </ul>
    </div>
  );
}

const RESULT_WORDS: Record<string, string> = {
  annexation: "annexed the country",
  puppet: "installed a loyal government",
  elections: "allowed local elections",
  revolution: "spread its revolution",
  concessions: "took economic concessions and installed a dependent government",
  protectorate: "placed the country under its protection",
  neutral: "supported a neutral government",
  local: "left the local winner to govern on its own",
};

export function ConflictView({ state, conflict }: { state: WorldState; conflict: BackedConflict }) {
  const entrants = conflict.resolution?.draw?.entrants ?? entrantsOf(conflict);
  const total = entrants.reduce((n, e) => n + e.weight, 0);
  const r = conflict.resolution;
  const days = state.tick - conflict.startDay;
  return (
    <div className="vn-conflict">
      <div className="vn-kind">{conflict.kind === "collapse" ? "Civil war" : "Regional crisis"} in {AREAS[conflict.area] ?? "the region"}</div>
      <p>{conflict.cause}</p>
      <div className="muted">
        Began {conflict.startDate}. {r ? "Ended " + r.endDate + "." : "Day " + days + " of the war. It lasts at least six months and ends within two years."}
      </div>
      {conflict.factions.map((f) => {
        const mine = entrants.filter((e) => e.factionId === f.id);
        const weight = mine.reduce((n, e) => n + e.weight, 0);
        const backers = conflict.backers.filter((b) => b.factionId === f.id);
        const won = r?.winnerFaction === f.id;
        return (
          <div key={f.id} className={"vn-faction" + (won ? " winner" : "")}>
            <div className="vn-faction-head">
              <strong><i className="vn-swatch" style={{ background: FAMILY_INFO[f.family].color }} />{f.name}{won ? " (winner)" : ""}</strong>
              <span>{pct(weight, total)}% chance</span>
            </div>
            <div className="muted">{ideologyLabel(f.ideology)}, {FAMILY_INFO[f.family].label.toLowerCase()}. Local support {f.localSupport}.</div>
            <div className="vn-odds"><span style={{ width: pct(weight, total) + "%", background: FAMILY_INFO[f.family].color }} /></div>
            {backers.length === 0 && <div className="vn-backer muted">No foreign backer. It relies on its own supporters.</div>}
            {backers.map((b) => (
              <div key={b.tag} className="vn-backer">
                <strong>{countryName(state, b.tag)}</strong> backs it with weight {b.weight}{b.reinforced ? ", reinforced" : ""}. <span className="muted">{b.reason}</span>
              </div>
            ))}
          </div>
        );
      })}
      {conflict.abstained.length > 0 && (
        <div className="muted">Stayed out: {conflict.abstained.map((t) => countryName(state, t)).join(", ")}.</div>
      )}
      {r?.draw && <DrawView state={state} conflict={conflict} draw={r.draw} />}
      {r && (
        <p>
          <strong>{r.winnerName}</strong> won.{" "}
          {r.backer
            ? countryName(state, r.backer) + ", its leading backer, " + (RESULT_WORDS[r.type] ?? "shaped the settlement") + "."
            : "No foreign backer decided the outcome."}
        </p>
      )}
      {r && !r.draw && <p className="muted">{r.text}</p>}
      {conflict.followUp && <p className="muted">Later: {conflict.followUp}</p>}
    </div>
  );
}
