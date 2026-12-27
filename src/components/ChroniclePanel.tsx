import { filterChronicle, type ChronicleFilter } from "../engine/chronicle";
import type { ChronicleEntry } from "../engine/state";

interface Props {
  entries: ChronicleEntry[];
  filter: ChronicleFilter;
  selectedOnly: boolean;
  selectedTag: string | null;
  onFilter: (filter: ChronicleFilter) => void;
  onSelectedOnly: (value: boolean) => void;
  onSelectTag: (tag: string) => void;
}

const FILTERS: { id: ChronicleFilter; label: string }[] = [
  { id: "major", label: "Major" },
  { id: "all", label: "All" },
  { id: "events", label: "Events" },
  { id: "focuses", label: "Focuses" },
  { id: "diplomacy", label: "Diplomacy/Wars" },
];

export function ChroniclePanel({ entries, filter, selectedOnly, selectedTag, onFilter, onSelectedOnly, onSelectTag }: Props) {
  const shown = filterChronicle(entries, filter, selectedOnly ? selectedTag : null).slice().reverse();
  return (
    <section className="chronicle">
      <div className="tabs">
        <strong style={{ color: "#d7b56d", marginRight: 6 }}>Chronicle</strong>
        {FILTERS.map((f) => (
          <button key={f.id} className={filter === f.id ? "active" : ""} onClick={() => onFilter(f.id)}>{f.label}</button>
        ))}
        <button className={selectedOnly ? "active" : ""} onClick={() => onSelectedOnly(!selectedOnly)} disabled={!selectedTag}>
          Selected Country
        </button>
      </div>
      <div className="chronicle-list">
        {shown.length === 0 && <div className="muted">No entries yet.</div>}
        {shown.map((entry, i) => (
          <div className="entry" key={entry.tick + "-" + i + "-" + entry.text}>
            <span className="muted">{entry.date}</span>
            {entry.tag ? (
              <button className="tag-link" onClick={() => onSelectTag(entry.tag!)}>{entry.tag}</button>
            ) : (
              <span className="muted">World</span>
            )}
            <span>{entry.text}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
