import type { NarrativeEvent } from "../schema/types";
import type { PendingEventChoice } from "../engine/state";
import { summarizeEffects } from "../ui/effects";

interface Props {
  pending: PendingEventChoice;
  event: NarrativeEvent | undefined;
  queueCount: number;
  onChoose: (optionId: string) => void;
}

export function EventModal({ pending, event, queueCount, onChoose }: Props) {
  const scope = event?.scope ?? (pending.tag ? "country" : "global");
  return (
    <div className="modal-back">
      <div className="modal" role="dialog" aria-modal="true">
        <div className="row">
          <span className="chip">{scope === "global" ? "World news" : "Country event"}</span>
          {queueCount > 1 && <span className="muted">{queueCount} events waiting</span>}
        </div>
        <h2>{pending.title}</h2>
        <p>{pending.description}</p>
        {pending.options.map((option) => {
          const full = event?.options.find((o) => o.id === option.id);
          return (
            <button key={option.id} className="option" onClick={() => onChoose(option.id)}>
              {option.label}
              <small>{option.tooltip ?? summarizeEffects(full?.effects).join("; ")}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
