import type { WorldState } from "../engine/state";
import { storyDay } from "../engine/wars";

export function WarStories({ state, readOnly, onEnable }: {
  state: WorldState;
  readOnly: boolean;
  onEnable: () => void;
}) {
  const wars = state.storyWars;
  const name = (tag: string) => state.countries[tag]?.name ?? tag;
  return (
    <section className="war-stories" aria-label="Wars and their outcomes">
      <div className="row">
        <strong>Wars and their outcomes</strong>
        {!state.storyChoices && (
          <button onClick={onEnable} disabled={readOnly}>{wars ? "Enable ongoing story" : "Enable story wars"}</button>
        )}
      </div>
      {!wars ? (
        <p className="muted">This saved game uses the earlier rules. Enabling story wars will make rival movements go to war and bring every war to an end within one year.</p>
      ) : (
        <>
          {wars.active.length === 0 && <p className="muted">The world is at peace. Rival political movements may start new wars; every war ends within one year.</p>}
          {wars.active.map((w) => (
            <div className="war-story" key={w.a + "|" + w.b + "|" + w.startDay}>
              <strong>{name(w.a)} and {name(w.b)}</strong>{" "}
              <span className="muted">Day {storyDay(state) - w.startDay} of at most {w.deadlineDay - w.startDay}</span>
              <p>{w.cause}</p>
            </div>
          ))}
          {wars.resolved.slice(-3).reverse().map((w) => (
            <div className="war-story" key={"end" + w.a + "|" + w.b + "|" + w.startDay + "|" + w.endDay}>
              <span className="muted">Ended {w.endDate}</span>
              <p>{w.outcome}</p>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
