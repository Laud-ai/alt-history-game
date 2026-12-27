interface Checkpoint {
  tick: number;
  date: string;
}

interface Props {
  checkpoints: Checkpoint[];
  index: number;
  viewingHistory: boolean;
  inspectedDate: string;
  liveDate: string;
  onIndex: (index: number) => void;
  onReturnLive: () => void;
  onBranch: () => void;
}

export function TimelineBar(props: Props) {
  const max = Math.max(0, props.checkpoints.length - 1);
  const start = props.checkpoints[0]?.date ?? props.liveDate;
  return (
    <div className="timeline-bar">
      <button onClick={() => props.onIndex(Math.max(0, props.index - 1))} disabled={props.index <= 0}>Prev</button>
      <input
        aria-label="Timeline"
        type="range"
        min={0}
        max={max}
        value={Math.min(props.index, max)}
        onChange={(e) => props.onIndex(Number(e.target.value))}
      />
      <button onClick={() => props.onIndex(Math.min(max, props.index + 1))} disabled={props.index >= max}>Next</button>
      <span className="muted">{start}</span>
      <span>{props.inspectedDate}</span>
      <span className="muted">{props.liveDate}</span>
      {props.viewingHistory && <span className="history-badge">Viewing History: {props.inspectedDate}</span>}
      {props.viewingHistory && <button onClick={props.onReturnLive}>Return to Live</button>}
      {props.viewingHistory && <button className="primary" onClick={props.onBranch}>Branch from Here</button>}
    </div>
  );
}
