export type Speed = "1x" | "2x" | "5x" | "max";

interface Props {
  date: string;
  tick: number;
  playing: boolean;
  speed: Speed;
  seed: number;
  seedDraft: string;
  playerTag: string | null;
  selectedTag: string | null;
  autoPause: boolean;
  onPlayPause: () => void;
  onSpeed: (speed: Speed) => void;
  onStep: (n: number) => void;
  onSeedDraft: (value: string) => void;
  onNewSeed: () => void;
  onReset: () => void;
  onObserver: () => void;
  onPlaySelected: () => void;
  onAutoPause: (value: boolean) => void;
  onOpenSetup: () => void;
  onSaveRun: () => void;
  onLoadRun: (file: File) => void;
  onQuickSave: () => void;
  onQuickLoad: () => void;
}

export function TopBar(props: Props) {
  return (
    <header className="topbar">
      <div className="brand">ALT-HISTORY</div>
      <div className="date">{props.date}</div>
      <span className="muted">Tick {props.tick}</span>
      <div className="sep" />
      <button className="primary" onClick={props.onPlayPause}>{props.playing ? "Pause" : "Play"}</button>
      <div className="group">
        {(["1x", "2x", "5x", "max"] as Speed[]).map((s) => (
          <button key={s} className={props.speed === s ? "active" : ""} onClick={() => props.onSpeed(s)}>{s === "max" ? "Max" : s}</button>
        ))}
      </div>
      <div className="group">
        <button onClick={() => props.onStep(1)}>+1</button>
        <button onClick={() => props.onStep(7)}>+7</button>
        <button onClick={() => props.onStep(30)}>+30</button>
      </div>
      <div className="sep" />
      <label className="group">
        Seed
        <input
          value={props.seedDraft}
          onChange={(e) => props.onSeedDraft(e.target.value)}
          style={{ width: 72, background: "#0e141c", color: "#e7eef6", border: "1px solid #2c3d52", borderRadius: 6, padding: "4px 6px" }}
        />
      </label>
      <button onClick={props.onNewSeed}>New Seed</button>
      <button onClick={props.onReset}>Reset</button>
      <button onClick={props.onOpenSetup}>Modules / Setup</button>
      <button onClick={props.onSaveRun}>Save Run</button>
      <label className="group">
        Load Run
        <input
          aria-label="Load Run"
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) props.onLoadRun(file);
            e.target.value = "";
          }}
        />
      </label>
      <button onClick={props.onQuickSave}>Quick Save</button>
      <button onClick={props.onQuickLoad}>Quick Load</button>
      <div className="sep" />
      <button className={props.playerTag === null ? "active" : ""} onClick={props.onObserver}>Observer</button>
      <button className={props.playerTag ? "active" : ""} onClick={props.onPlaySelected} disabled={!props.selectedTag}>
        Play as Selected Country
      </button>
      <span className="muted">{props.playerTag ? "Playing " + props.playerTag : "Observer"}</span>
      <label className="group">
        <input type="checkbox" checked={props.autoPause} onChange={(e) => props.onAutoPause(e.target.checked)} />
        Auto-pause on event
      </label>
    </header>
  );
}
