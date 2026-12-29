import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { SimulationEngine } from "../engine/engine";
import type { ChronicleFilter } from "../engine/chronicle";
import { world2025Modules, world2025Scenario } from "../data/world2025";
import type { Speed } from "./TopBar";
import { WorldMap, type MapMode } from "./WorldMap";
import { ChroniclePanel } from "./ChroniclePanel";
import { FocusTreeViewer } from "./FocusTreeViewer";
import { ModuleManagerModal } from "./ModuleManagerModal";
import { TimelineBar } from "./TimelineBar";
import { ConflictView, countryName } from "../ui/ConflictView";
import { novelDecisions, activeConflicts, AREAS, FAMILY_INFO, familyOf, finalEntrants } from "../engine/visualNovel";
import type { BackedConflict } from "../engine/visualNovelTypes";
import type { WorldState } from "../engine/state";
import { buildRunSave, parseRunSave, type RunSave } from "../setup/saveFile";
import type { CountryModule, ScenarioDefinition } from "../schema/types";
import { cloneJson } from "../setup/worldSetup";
import { ideologyLabel } from "../ui/ideologies";
import "../novel.css";

function makeEngine(
  seed: number,
  playerTag: string | null,
  autoPause: boolean,
  modules: CountryModule[],
  scenario: ScenarioDefinition,
  visualNovel: boolean,
) {
  return new SimulationEngine({
    seed,
    playerTag,
    autoPause,
    modules,
    scenario,
    ...(visualNovel ? { visualNovel: true } : { storyWars: true, storyChoices: true }),
  });
}

const SPEED_TICKS: Record<Speed, number> = { "1x": 1, "2x": 2, "5x": 5, max: 20 };
const SPEED_MS: Record<Speed, number> = { "1x": 700, "2x": 450, "5x": 280, max: 80 };

type Drawer = "country" | "decisions" | "focuses" | "blocs" | "wars" | "chronicle" | "setup";
const DRAWERS: { id: Drawer; label: string }[] = [
  { id: "country", label: "Country" },
  { id: "decisions", label: "Decisions" },
  { id: "focuses", label: "Focuses" },
  { id: "blocs", label: "Blocs" },
  { id: "wars", label: "Wars" },
  { id: "chronicle", label: "Chronicle" },
  { id: "setup", label: "Setup" },
];

const PHASE_WORDS: Record<string, string> = {
  struggles: "Local struggles",
  escalation: "Rising tension",
  gathering: "Blocs gathering",
  final: "Final contest",
  after: "Postwar order",
};

export function App() {
  const modulesRef = useRef<CountryModule[]>(cloneJson(world2025Modules));
  const scenarioRef = useRef<ScenarioDefinition>(cloneJson(world2025Scenario));
  const engineRef = useRef<SimulationEngine>(makeEngine(2025, null, true, modulesRef.current, scenarioRef.current, true));
  const [started, setStarted] = useState(false);
  const [openingChoice, setOpeningChoice] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [registry, setRegistry] = useState<CountryModule[]>(modulesRef.current);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>("1x");
  const [seed, setSeed] = useState(2025);
  const [seedDraft, setSeedDraft] = useState("2025");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [mode, setMode] = useState<MapMode>("political");
  const [autoPause, setAutoPause] = useState(true);
  const [filter, setFilter] = useState<ChronicleFilter>("major");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const liveRef = useRef<WorldState | null>(null);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [saveNotice, setSaveNotice] = useState("");
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [drawerStory, setDrawerStory] = useState<{ key: string } | null>(null);
  const [openConflict, setOpenConflict] = useState<string | null>(null);
  const [newsSeen, setNewsSeen] = useState(0);
  const [newsOpen, setNewsOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const [timeBottom, setTimeBottom] = useState(140);
  const [newsTiming, setNewsTiming] = useState<{ activeId: number | null; since: number; nextDay: number }>({ activeId: null, since: 0, nextDay: 0 });
  const [quietNews, setQuietNews] = useState<number[]>([]);

  const engine = engineRef.current;
  const state = engine.snapshot();
  const vn = state.visualNovel;
  const readOnly = historyIndex !== null;
  const player = state.playerTag;

  useEffect(() => {
    if (!playing || !started) return;
    const id = window.setInterval(() => {
      const result = engineRef.current.step(SPEED_TICKS[speed]);
      if (result.paused) setPlaying(false);
      bump();
    }, SPEED_MS[speed]);
    return () => window.clearInterval(id);
  }, [playing, speed, started]);

  function resetWith(nextSeed: number, playerTag: string | null, visualNovel = true) {
    liveRef.current = null;
    setHistoryIndex(null);
    engineRef.current = makeEngine(nextSeed, playerTag, autoPause, modulesRef.current, scenarioRef.current, visualNovel);
    setSeed(nextSeed);
    setSeedDraft(String(nextSeed));
    setPlaying(false);
    setNewsSeen(0);
    setNewsTiming({ activeId: null, since: 0, nextDay: 0 });
    setQuietNews([]);
    setNewsOpen(false);
    setSaveNotice("");
    setOpenConflict(null);
    bump();
  }

  function downloadSave(save: RunSave) {
    const blob = new Blob([JSON.stringify(save, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "alt-history-run-" + save.state.date + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function currentSave(): RunSave {
    const engineNow = engineRef.current;
    if (liveRef.current) {
      const viewing = engineNow.snapshot();
      engineNow.restore(liveRef.current);
      engineNow.captureCheckpoint();
      const save = buildRunSave(scenarioRef.current, modulesRef.current, engineNow.exportSave());
      engineNow.restore(viewing);
      return save;
    }
    engineNow.captureCheckpoint();
    return buildRunSave(scenarioRef.current, modulesRef.current, engineNow.exportSave());
  }

  function applySave(save: RunSave) {
    scenarioRef.current = save.scenario;
    modulesRef.current = save.modules;
    setRegistry(save.modules);
    const next = makeEngine(save.state.seed, save.state.playerTag, autoPause, save.modules, save.scenario, false);
    next.loadSave({ kind: "alt-history-save", version: 1, state: save.state, history: save.history });
    engineRef.current = next;
    liveRef.current = null;
    setHistoryIndex(null);
    setSeed(save.state.seed);
    setSeedDraft(String(save.state.seed));
    setSelectedTag(save.state.playerTag);
    setPlaying(false);
    setStarted(true);
    setNewsSeen(next.state.visualNovel?.news.at(-1)?.id ?? 0);
    setNewsTiming({ activeId: null, since: 0, nextDay: 0 });
    setQuietNews([]);
    setNewsOpen(false);
    setOpenConflict(null);
    const loadedPending = next.snapshot().pending[0];
    setDrawerStory(drawer === "setup" && loadedPending ? {
      key: loadedPending.kind === "event" ? "event:" + loadedPending.eventId : "focus:" + loadedPending.tag + ":" + loadedPending.options.join(","),
    } : null);
    setSaveNotice("Loaded the saved game from " + save.state.date + ".");
    bump();
  }

  function loadText(text: string) {
    const parsed = parseRunSave(text);
    if (!parsed.ok) {
      setSaveNotice(parsed.error);
      bump();
      return;
    }
    applySave(parsed.save);
  }

  function scrubTo(index: number) {
    const engineNow = engineRef.current;
    if (liveRef.current === null) {
      engineNow.captureCheckpoint();
      liveRef.current = engineNow.snapshot();
    }
    const snap = engineNow.history[index];
    if (!snap) return;
    const latest = engineNow.history.length - 1;
    if (index >= latest && liveRef.current) {
      engineNow.restore(liveRef.current);
      liveRef.current = null;
      setHistoryIndex(null);
      setPlaying(false);
      bump();
      return;
    }
    engineNow.restoreCheckpoint(index);
    setHistoryIndex(index);
    setPlaying(false);
    bump();
  }

  function returnToLive() {
    if (liveRef.current) engineRef.current.restore(liveRef.current);
    liveRef.current = null;
    setHistoryIndex(null);
    bump();
  }

  function branchFromHere() {
    engineRef.current.truncateHistoryAfter(engineRef.current.state.tick);
    liveRef.current = null;
    setHistoryIndex(null);
    setPlaying(false);
    setNewsSeen(engineRef.current.state.visualNovel?.news.at(-1)?.id ?? 0);
    setNewsTiming({ activeId: null, since: 0, nextDay: 0 });
    setQuietNews([]);
    setNewsOpen(false);
    setOpenConflict(null);
    setSaveNotice("Started a new branch from " + engineRef.current.state.date + ".");
    bump();
  }

  const pending = state.pending[0];
  const pendingEvent = pending && pending.kind === "event" ? pending : undefined;
  const pendingFocus = pending && pending.kind === "focus" ? pending : undefined;
  const novelPrompt = pendingEvent && vn ? vn.prompts.find((p) => p.eventId === pendingEvent.eventId) : undefined;
  const promptConflict = novelPrompt?.conflictId && vn ? vn.conflicts.find((c) => c.id === novelPrompt.conflictId) : undefined;
  const eventDef = pendingEvent
    ? [...engine.modules.values()].flatMap((m) => m.events).find((e) => e.id === pendingEvent.eventId)
    : undefined;

  const day = state.tick * (state.tickUnit === "week" ? 7 : 1);
  const unseenNews = vn ? vn.news.filter((n) => n.id > newsSeen && !quietNews.includes(n.id)) : [];
  const latestNews = unseenNews.find((n) => n.id === newsTiming.activeId) ?? unseenNews.at(-1);
  const showNews = !!latestNews && newsTiming.activeId !== null && unseenNews.length > 0 && !pending && started && !readOnly;

  useLayoutEffect(() => {
    const el = timeRef.current;
    if (!el) return;
    const update = () => setTimeBottom(Math.ceil(el.offsetTop + el.offsetHeight));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [started]);

  useEffect(() => {
    if (!started || readOnly || pending || !vn) return;
    if (newsTiming.activeId !== null) {
      if (unseenNews.length === 0) {
        setNewsTiming({ activeId: null, since: 0, nextDay: newsTiming.nextDay });
      } else if (!newsOpen && day - newsTiming.since >= 21) {
        setNewsSeen(vn.news.at(-1)?.id ?? newsSeen);
        setNewsTiming({ activeId: null, since: 0, nextDay: Math.max(newsTiming.nextDay, newsTiming.since + 45) });
      }
      return;
    }
    if (unseenNews.length > 0 && day >= newsTiming.nextDay) {
      setNewsTiming({ activeId: unseenNews.at(-1)!.id, since: day, nextDay: day + 45 });
    }
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!started || setupOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, select, textarea, [contenteditable=true]")) return;
      if (e.key === "Escape") {
        if (openConflict) setOpenConflict(null);
        else setDrawer(null);
      } else if (e.code === "Space" && !target?.closest("button, [role=button]") && !readOnly) {
        e.preventDefault();
        if (!engineRef.current.isPaused()) setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [started, setupOpen, openConflict, readOnly]);

  const conflicts = vn?.conflicts ?? [];
  const active = vn ? activeConflicts(state) : [];
  const conflictTags = active.map((c) => c.tag);
  const blocColors: Record<string, string> = {};
  if (vn) for (const [id, b] of Object.entries(vn.blocs)) blocColors[id] = b.color;
  const shownConflict: BackedConflict | undefined = openConflict ? conflicts.find((c) => c.id === openConflict) : undefined;

  const countries = Object.values(state.countries).sort((a, b) => a.name.localeCompare(b.name));
  const selected = selectedTag ? state.countries[selectedTag] : undefined;
  const playerCountry = player ? state.countries[player] : undefined;

  const storyKey = pending && !readOnly
    ? pending.kind === "event" ? "event:" + pending.eventId : "focus:" + pending.tag + ":" + pending.options.join(",")
    : shownConflict ? "conflict:" + shownConflict.id : null;
  const drawerFront = !!drawer && !!drawerStory && drawerStory.key === storyKey;

  useEffect(() => {
    if (!drawer || (drawerStory && drawerStory.key !== storyKey)) {
      if (drawerStory) setDrawerStory(null);
    }
  }, [drawer, storyKey, drawerStory]);

  function toggleDrawer(id: Drawer) {
    const closing = drawer === id && (!storyKey || drawerFront || !window.matchMedia("(max-width: 700px)").matches);
    setDrawer(closing ? null : id);
    setDrawerStory(!closing && storyKey && pending && !readOnly ? { key: storyKey } : null);
    setOpenConflict(null);
  }

  function dismissNews() {
    setNewsSeen(vn?.news.at(-1)?.id ?? newsSeen);
    setNewsOpen(false);
    setNewsTiming({ activeId: null, since: 0, nextDay: Math.max(newsTiming.nextDay, newsTiming.since + 45) });
  }

  function startGame() {
    const parsed = Number(seedDraft);
    resetWith(Number.isFinite(parsed) ? parsed : seed, openingChoice, true);
    setSelectedTag(openingChoice);
    setStarted(true);
    setDrawer(null);
  }

  const decisionsBadge = player && !readOnly ? (vn ? novelDecisions(state).filter((d) => d.available).length : 0) : 0;

  return (
    <div className={"vn-root" + (started ? " started" : "") + (drawer ? " has-drawer" : "") + (drawerFront ? " drawer-front" : "") + (pending || shownConflict ? " has-story" : "") + (readOnly ? " replaying" : "")}
      style={{ "--vn-time-bottom": timeBottom + "px" } as CSSProperties}>
      <div className="vn-map">
        <WorldMap
          engine={engine}
          state={state}
          selectedTag={selectedTag}
          mode={mode}
          onMode={setMode}
          conflictTags={conflictTags}
          blocColors={blocColors}
          hideToolbar
          onSelect={(tag) => {
            setSelectedTag(tag);
            setDrawer("country");
          }}
        />
      </div>

      {started && (
        <div className="vn-mapmodes" role="group" aria-label="Map view">
          {(["political", "ideology", "factions", "wars"] as MapMode[]).map((m) => (
            <button key={m} className={mode === m ? "active" : ""} onClick={() => setMode(m)}>
              {m === "political" ? "Countries" : m === "ideology" ? "Politics" : m === "factions" ? "Blocs" : "Wars"}
            </button>
          ))}
        </div>
      )}

      {started && (
        <nav className="vn-tabs" aria-label="Menus">
          {DRAWERS.map((d) => (
            <button key={d.id} className={"vn-tab" + (drawer === d.id ? " active" : "")} onClick={() => toggleDrawer(d.id)} aria-expanded={drawer === d.id}>
              {d.label}
              {d.id === "decisions" && decisionsBadge > 0 && <span className="vn-badge">{decisionsBadge}</span>}
              {d.id === "wars" && active.length > 0 && <span className="vn-badge">{active.length}</span>}
            </button>
          ))}
        </nav>
      )}

      {started && (
        <div className="vn-time" ref={timeRef}>
          <div className="vn-time-head">
            <div className="vn-role">{player ? countryName(state, player) : "Observer"}</div>
            <div className="vn-date">{state.date}</div>
          </div>
          <div className="vn-time-row">
            <button className="primary" disabled={readOnly || (!playing && !!pending && autoPause)} title="Space pauses or resumes time" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"}>{playing ? "Pause" : "Play"}</button>
            {(["1x", "2x", "5x", "max"] as Speed[]).map((s) => (
              <button key={s} className={speed === s ? "active" : ""} onClick={() => setSpeed(s)}>{s === "max" ? "Max" : s}</button>
            ))}
          </div>
          <div className="vn-time-row">
            <button disabled={readOnly} onClick={() => { engine.step(1); bump(); }}>+1 day</button>
            <button disabled={readOnly} onClick={() => { engine.step(7); bump(); }}>+7 days</button>
            <button disabled={readOnly} onClick={() => { engine.step(30); bump(); }}>+30 days</button>
          </div>
          {vn && (
            <div className="vn-tension" title="World tension">
              <span>Tension {Math.round(vn.tension)}</span>
              <span className="bar"><span style={{ width: Math.max(0, Math.min(100, vn.tension)) + "%" }} /></span>
              <span>{PHASE_WORDS[vn.phase] ?? ""}</span>
            </div>
          )}
        </div>
      )}

      {started && readOnly && (
        <div className="vn-history-banner">
          <span>Looking back at {state.date}</span>
          <button onClick={returnToLive}>Return to present</button>
          <button className="primary" onClick={branchFromHere}>Branch from Here</button>
        </div>
      )}

      {started && drawer && (
        <aside className="vn-drawer" aria-label={DRAWERS.find((d) => d.id === drawer)?.label}>
          <div className="vn-drawer-head">
            <h2>{drawer === "setup" ? "Setup and saves" : DRAWERS.find((d) => d.id === drawer)?.label}</h2>
            <button onClick={() => setDrawer(null)} aria-label="Close menu">Close</button>
          </div>
          <div className="vn-drawer-body" key={drawer}>
            {drawer === "country" && (
              selected ? (
                <CountryDetails state={state} tag={selected.tag} engine={engine} onPick={(t) => setSelectedTag(t)}
                  onPlay={() => { engine.setPlayerTag(selected.tag); bump(); }}
                  onObserve={() => { engine.setPlayerTag(null); bump(); }} readOnly={readOnly} />
              ) : (
                <div>
                  <p className="muted">Click a country on the map to see it here.</p>
                  <div className="vn-country-grid">
                    {countries.map((c) => <button key={c.tag} onClick={() => setSelectedTag(c.tag)}><i className="vn-swatch" style={{ background: c.color }} />{c.name}</button>)}
                  </div>
                </div>
              )
            )}

            {drawer === "decisions" && (
              <DecisionsDrawer state={state} engine={engine} readOnly={readOnly} onChange={bump} />
            )}

            {drawer === "focuses" && (
              playerCountry ? (
                <div>
                  <p className="muted">
                    {playerCountry.activeFocus
                      ? "Current focus: " + (engine.focusesOf(player!).find((f) => f.id === playerCountry.activeFocus!.id)?.name ?? "in progress") + ", " + Math.max(0, playerCountry.activeFocus.remaining) + " days left."
                      : "No focus is under way."}
                  </p>
                  <FocusTreeViewer engine={engine} tag={player!} country={playerCountry} playerMode={!readOnly}
                    onStart={(id) => { if (!readOnly) { engine.chooseFocus(id); bump(); } }} />
                </div>
              ) : selected ? (
                <FocusTreeViewer engine={engine} tag={selected.tag} country={selected} playerMode={false} onStart={() => undefined} />
              ) : <p className="muted">You are observing. Click a country to see its focuses.</p>
            )}

            {drawer === "blocs" && <BlocsDrawer state={state} />}

            {drawer === "wars" && (
              <WarsDrawer state={state} onOpen={(id) => setOpenConflict(id)} />
            )}

            {drawer === "chronicle" && (
              <ChroniclePanel entries={state.chronicle} filter={filter} selectedOnly={selectedOnly} selectedTag={selectedTag}
                onFilter={setFilter} onSelectedOnly={setSelectedOnly} onSelectTag={(t) => { setSelectedTag(t); setDrawer("country"); }} />
            )}

            {drawer === "setup" && (
              <div>
                <h3>Saves</h3>
                <div className="vn-actions">
                  <button onClick={() => downloadSave(currentSave())}>Save to file</button>
                  <button onClick={() => fileRef.current?.click()}>Load from file</button>
                  <input ref={fileRef} aria-label="Load saved game" type="file" accept="application/json,.json" style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) { const reader = new FileReader(); reader.onload = () => loadText(String(reader.result ?? "")); reader.readAsText(file); }
                      e.target.value = "";
                    }} />
                  <button onClick={() => {
                    try {
                      localStorage.setItem("alt-history-quick-save", JSON.stringify(currentSave()));
                      setSaveNotice("Quick save stored.");
                    } catch {
                      setSaveNotice("Quick save failed because browser storage is full or unavailable. Use Save to file instead.");
                    }
                    bump();
                  }}>Quick save</button>
                  <button onClick={() => {
                    const text = localStorage.getItem("alt-history-quick-save");
                    if (!text) { setSaveNotice("No quick save stored."); bump(); return; }
                    loadText(text);
                  }}>Quick load</button>
                </div>
                {saveNotice && <div className="vn-notice">{saveNotice}</div>}

                <h3>Timeline</h3>
                <p className="muted">Move back through earlier days to look at them. Branch from Here continues the story from the day you are viewing.</p>
                <div className="vn-timeline">
                  <TimelineBar
                    checkpoints={engine.history}
                    index={historyIndex ?? Math.max(0, engine.history.length - 1)}
                    viewingHistory={readOnly}
                    inspectedDate={state.date}
                    liveDate={liveRef.current?.date ?? state.date}
                    onIndex={scrubTo}
                    onReturnLive={returnToLive}
                    onBranch={branchFromHere}
                  />
                </div>

                <h3>Your role</h3>
                <div className="vn-actions">
                  <button className={player === null ? "active" : ""} disabled={readOnly} onClick={() => { engine.setPlayerTag(null); bump(); }}>Watch as observer</button>
                  <button disabled={readOnly || !selectedTag || selectedTag === player} onClick={() => { if (selectedTag) { engine.setPlayerTag(selectedTag); bump(); } }}>
                    Play as {selectedTag ? countryName(state, selectedTag) : "selected country"}
                  </button>
                </div>
                <label className="vn-actions">
                  <input type="checkbox" checked={autoPause} onChange={(e) => { setAutoPause(e.target.checked); engine.setAutoPause(e.target.checked); bump(); }} />
                  Pause when a decision is waiting
                </label>

                <h3>New game</h3>
                <div className="vn-actions">
                  <label>Seed <input aria-label="Seed" value={seedDraft} onChange={(e) => setSeedDraft(e.target.value)} style={{ width: 80 }} /></label>
                  <button onClick={() => { setStarted(false); setDrawer(null); setPlaying(false); }}>Back to opening screen</button>
                </div>

                <h3>Modules and imports</h3>
                <div className="vn-actions">
                  <button onClick={() => setSetupOpen(true)}>Open module manager</button>
                </div>
                {vn ? (
                  <p className="muted">This game uses the narrative rules: backed conflicts, blocs and story chapters.</p>
                ) : (
                  <div>
                    <p className="muted">This saved game uses the earlier rules. You can switch it to the narrative rules; wars already under way will end through mediation.</p>
                    <button disabled={readOnly} onClick={() => { engine.enableVisualNovel(); bump(); }}>Switch to narrative rules</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {started && shownConflict && !pending && (
        <div className="vn-story" role="dialog" aria-label="Conflict">
          <div className="row vn-conflict-head" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <h2 style={{ margin: 0 }}>{countryName(state, shownConflict.tag)}</h2>
            <button onClick={() => setOpenConflict(null)}>Close</button>
          </div>
          <ConflictView state={state} conflict={shownConflict} />
        </div>
      )}

      {started && vn?.final && !pending && !shownConflict && drawer === "wars" && null}

      {started && pendingEvent && !readOnly && (
        <div className="vn-story" key={pendingEvent.eventId} role="dialog" aria-label={pendingEvent.title}>
          <div className="vn-kind">{novelPrompt ? promptKindWords(novelPrompt.kind) : (pendingEvent.tag ? "Event" : "World news")}</div>
          <h2>{pendingEvent.title}</h2>
          <p>{pendingEvent.description}</p>
          {promptConflict && <ConflictView state={state} conflict={promptConflict} storyText={pendingEvent.description} />}
          {novelPrompt?.kind === "final" && vn?.final && <FinalView state={state} />}
          {pendingEvent.options.map((option) => {
            const full = eventDef?.options.find((o) => o.id === option.id);
            return (
              <button key={option.id} className="option" onClick={() => {
                if (vn && novelPrompt?.conflictId) {
                  const duplicates = vn.news.filter((n) => n.id > newsSeen && n.conflictId === novelPrompt.conflictId && n.date === state.date).map((n) => n.id);
                  if (duplicates.length) setQuietNews((q) => [...q.slice(-40), ...duplicates]);
                }
                engine.chooseEventOption(pendingEvent.eventId, option.id);
                bump();
              }}>
                {option.label}
                {(option.tooltip || full) && <small>{option.tooltip ?? ""}</small>}
              </button>
            );
          })}
        </div>
      )}

      {started && pendingFocus && !readOnly && (
        <div className="vn-story" role="dialog" aria-label="Choose a focus">
          <div className="vn-kind">National focus</div>
          <h2>Choose the next focus for {countryName(state, pendingFocus.tag)}</h2>
          {pendingFocus.options.map((id) => {
            const f = engine.focusesOf(pendingFocus.tag).find((x) => x.id === id);
            return (
              <button key={id} className="option" onClick={() => { engine.chooseFocus(id); bump(); }}>
                {f?.name ?? id}
                {f?.description && <small>{f.description}</small>}
              </button>
            );
          })}
        </div>
      )}

      {showNews && latestNews && (
        <div className="vn-news" role="status" aria-label="News">
          <div className="vn-kind">News, {latestNews.date}{unseenNews.length > 1 ? ", " + unseenNews.length + " new" : ""}</div>
          <h3>{latestNews.title}</h3>
          {newsOpen && (
            <div className="vn-news-list">
              {[...unseenNews].reverse().map((n) => (
                <article key={n.id}>
                  {n.id !== latestNews.id && <strong>{n.title}</strong>}
                  <p>{n.text}</p>
                  {unseenNews.length > 1 && n.conflictId && conflicts.some((c) => c.id === n.conflictId) && (
                    <button onClick={() => setOpenConflict(n.conflictId!)}>See the conflict</button>
                  )}
                </article>
              ))}
            </div>
          )}
          <div className="vn-news-actions">
            {latestNews.conflictId && (unseenNews.length === 1 || !newsOpen) && conflicts.some((c) => c.id === latestNews.conflictId) && (
              <button onClick={() => setOpenConflict(latestNews.conflictId!)}>See the conflict</button>
            )}
            <button onClick={() => setNewsOpen((o) => !o)}>{newsOpen ? "Less" : "Read"}</button>
            <button onClick={dismissNews}>Dismiss</button>
          </div>
        </div>
      )}

      {!started && (
        <div className="vn-opening">
          <div className="vn-opening-card">
            <h1>The Great Fracture</h1>
            <p>
              It is {scenarioRef.current.startDate.slice(0, 4)}. Across the world, governments choose their paths, and rival ideals compete for followers.
              When a country breaks apart, local movements rise, and foreign powers with a stake in the region decide whom to back.
              The winner reunites the country, shaped by those who helped it. As tension grows, nations gather into blocs, until the largest rivals face a final contest.
            </p>
            <p>Lead one country through its decisions and story, or watch the world unfold as an observer.</p>
            <div className="vn-country-grid">
              <button className={"observer" + (openingChoice === null ? " active" : "")} onClick={() => setOpeningChoice(null)}>Watch as observer</button>
              {countries.map((c) => (
                <button key={c.tag} className={openingChoice === c.tag ? "active" : ""} onClick={() => setOpeningChoice(c.tag)}>
                  <i className="vn-swatch" style={{ background: c.color }} />{c.name}
                </button>
              ))}
            </div>
            <div className="vn-actions">
              <label>Seed <input aria-label="Seed" value={seedDraft} onChange={(e) => setSeedDraft(e.target.value)} style={{ width: 80 }} /></label>
              <button className="primary vn-start" onClick={startGame}>{openingChoice ? "Start as " + countryName(state, openingChoice) : "Start"}</button>
              <button onClick={() => fileRef.current?.click()}>Load saved game</button>
              <input ref={fileRef} aria-label="Load saved game" type="file" accept="application/json,.json" style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) { const reader = new FileReader(); reader.onload = () => loadText(String(reader.result ?? "")); reader.readAsText(file); }
                  e.target.value = "";
                }} />
              <button onClick={() => {
                const text = localStorage.getItem("alt-history-quick-save");
                if (!text) { setSaveNotice("No quick save stored."); return; }
                loadText(text);
              }}>Continue quick save</button>
              <button onClick={() => setSetupOpen(true)}>Modules and imports</button>
            </div>
            {saveNotice && <div className="vn-notice">{saveNotice}</div>}
          </div>
        </div>
      )}

      {setupOpen && (
        <ModuleManagerModal
          modules={registry}
          scenario={scenarioRef.current}
          seed={seed}
          onClose={() => setSetupOpen(false)}
          onRegistryChange={(next) => { modulesRef.current = next; setRegistry(next); }}
          onInspectCountry={(tag) => { setSelectedTag(tag); setSetupOpen(false); setDrawer("focuses"); }}
          onApply={(nextScenario, nextModules) => {
            scenarioRef.current = nextScenario;
            modulesRef.current = nextModules;
            setRegistry(nextModules);
            const keepNovel = !!engineRef.current.state.visualNovel || !started;
            engineRef.current = makeEngine(seed, started ? engineRef.current.state.playerTag : openingChoice, autoPause, nextModules, nextScenario, keepNovel);
            setPlaying(false);
            bump();
          }}
        />
      )}
    </div>
  );
}

function promptKindWords(kind: string): string {
  if (kind === "back") return "A war you can influence";
  if (kind === "civil") return "Your country is divided";
  if (kind === "result") return "The war is over";
  if (kind === "followup") return "After the settlement";
  if (kind === "domestic") return "At home";
  if (kind === "cross") return "Between nations";
  if (kind === "final") return "The final contest";
  if (kind === "final_result") return "The final contest is decided";
  return "Story";
}

function CountryDetails({ state, tag, engine, onPick, onPlay, onObserve, readOnly }: {
  state: WorldState; tag: string; engine: SimulationEngine; onPick: (t: string) => void; onPlay: () => void; onObserve: () => void; readOnly: boolean;
}) {
  const c = state.countries[tag]!;
  const vn = state.visualNovel;
  const dep = vn?.dependencies[tag];
  const subjects = vn ? Object.entries(vn.dependencies).filter(([, d]) => d.overlord === tag) : [];
  const bloc = c.factionId ? state.factions[c.factionId] : undefined;
  const focus = c.activeFocus ? engine.focusesOf(tag).find((f) => f.id === c.activeFocus!.id) : undefined;
  const area = vn ? vn.countryAreas[tag] : undefined;
  const bases = vn && area ? Object.entries(vn.areas[area] ?? {}).filter(([t]) => t !== tag && state.countries[t]).sort((a, b) => b[1].value - a[1].value) : [];
  const abroad = vn ? Object.entries(vn.areas).flatMap(([a, m]) => (m[tag] && a !== area ? [[a, m[tag]!] as const] : [])).sort((a, b) => b[1].value - a[1].value) : [];
  return (
    <div>
      <div className="country-title" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <i className="vn-swatch" style={{ background: c.color, width: 18, height: 18 }} />
        <strong style={{ fontSize: 18 }}>{c.name}</strong>
      </div>
      <div className="vn-list-row"><span>Leader</span><span>{c.leader || "None"}</span></div>
      <div className="vn-list-row"><span>Government</span><span>{ideologyLabel(c.ideology)}</span></div>
      <div className="vn-list-row"><span>Bloc</span><span>{bloc && bloc.memberTags.length >= 2 ? bloc.name : "None"}</span></div>
      {dep && <div className="vn-list-row"><span>Status</span><span>{dep.type === "annexed" ? "Annexed by " : dep.type === "puppet" ? "Puppet of " : "Aligned with "}{countryName(state, dep.overlord)}</span></div>}
      {subjects.length > 0 && <div className="vn-list-row"><span>Dependent countries</span><span>{subjects.map(([t, d]) => countryName(state, t) + (d.type === "annexed" ? " (annexed)" : d.type === "puppet" ? " (puppet)" : "")).join(", ")}</span></div>}
      <div className="vn-list-row"><span>Stability</span><span>{Math.round(c.vars.stability ?? 0)}</span></div>
      <div className="vn-list-row"><span>Political influence</span><span>{Math.round(c.vars.political_power ?? 0)}</span></div>
      <div className="vn-list-row"><span>Current focus</span><span>{focus ? focus.name + " (" + Math.max(0, c.activeFocus!.remaining) + " days left)" : "None"}</span></div>
      {area && <div className="vn-list-row"><span>Region</span><span>{AREAS[area] ?? area}</span></div>}
      {state.playerTag !== tag ? (
        <div className="vn-actions"><button disabled={readOnly} onClick={onPlay}>Play as {c.name}</button></div>
      ) : <p className="muted">You lead this country.</p>}
      {state.playerTag && state.playerTag !== tag && <div className="vn-actions"><button disabled={readOnly} onClick={onObserve}>Watch as observer</button></div>}
      {bases.length > 0 && (
        <>
          <h3>Foreign influence in {AREAS[area!] ?? "this region"}</h3>
          {bases.slice(0, 8).map(([t, b]) => (
            <div className="vn-list-row" key={t}><button className="tag-link" onClick={() => onPick(t)}>{countryName(state, t)}</button><span className="vn-influence">{b.reason} ({b.value})</span></div>
          ))}
        </>
      )}
      {abroad.length > 0 && (
        <>
          <h3>Influence abroad</h3>
          {abroad.slice(0, 8).map(([a, b]) => (
            <div className="vn-list-row" key={a}><span>{AREAS[a] ?? a}</span><span title={b.reason}>{b.value}</span></div>
          ))}
        </>
      )}
      <h3>Relations</h3>
      {Object.keys(c.opinions).length === 0 && <div className="muted">No notable relations.</div>}
      {Object.entries(c.opinions).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, v]) => (
        <div className="vn-list-row" key={t}><button className="tag-link" onClick={() => onPick(t)}>{countryName(state, t)}</button><span>{v > 0 ? "+" : ""}{Math.round(v)}</span></div>
      ))}
    </div>
  );
}

function DecisionsDrawer({ state, engine, readOnly, onChange }: { state: WorldState; engine: SimulationEngine; readOnly: boolean; onChange: () => void }) {
  const player = state.playerTag;
  if (!player || !state.countries[player]) return <p className="muted">You are observing. Choose a country to take decisions.</p>;
  const vn = state.visualNovel;
  const c = state.countries[player]!;
  const novel = vn ? novelDecisions(state) : [];
  const moduleDecisions = engine.decisionsOf(player);
  const available = new Set(engine.getAvailableDecisions(player).map((d) => d.id));
  return (
    <div>
      <p className="muted">{c.name} has {Math.round(c.vars.political_power ?? 0)} political influence to spend.</p>
      {novel.map((d) => (
        <div className="vn-decision" key={d.id}>
          <div className="row" style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><strong>{d.name}</strong><span className="muted">Cost {d.cost}</span></div>
          <p className="muted">{d.description}</p>
          {d.available && !readOnly ? <button className="primary" onClick={() => { engine.takeNovelDecision(d.id); onChange(); }}>Take</button> : <span className="muted">{d.reason ?? "Unavailable"}</span>}
        </div>
      ))}
      {moduleDecisions.length > 0 && <h3>National decisions</h3>}
      {moduleDecisions.map((decision) => {
        const active = c.activeDecisions.find((d) => d.id === decision.id);
        const cooldown = c.decisionCooldowns[decision.id] ?? 0;
        return (
          <div className="vn-decision" key={decision.id}>
            <strong>{decision.name}</strong>
            <p className="muted">{decision.description}</p>
            {active && <div>Under way, {active.remaining} days left</div>}
            {cooldown > 0 && !active && <span className="muted">Available again in {cooldown} days</span>}
            {available.has(decision.id) && !readOnly && <button className="primary" onClick={() => { engine.takeDecision(decision.id, player); onChange(); }}>Take</button>}
          </div>
        );
      })}
    </div>
  );
}

function BlocsDrawer({ state }: { state: WorldState }) {
  const vn = state.visualNovel;
  const blocs = Object.values(state.factions).filter((f) => f.memberTags.length >= 2);
  return (
    <div>
      {vn && <p className="muted">World tension is {Math.round(vn.tension)}. {PHASE_WORDS[vn.phase] ?? ""}.</p>}
      {blocs.length === 0 && <p className="muted">No blocs have formed yet. Countries gather into blocs as their paths and shared wars bring them together.</p>}
      {blocs.map((f) => {
        const subjects = new Set(vn?.blocs[f.id]?.subjects ?? []);
        const fam = vn?.blocs[f.id]?.family;
        return (
          <div className="vn-card" key={f.id}>
            <strong><i className="vn-swatch" style={{ background: vn?.blocs[f.id]?.color ?? "#c2a15a" }} />{f.name}</strong>
            <div className="muted">Led by {countryName(state, f.leaderTag)}{fam && fam !== "custom" ? ", " + FAMILY_INFO[fam].label.toLowerCase() : ""}</div>
            <div>
              {f.memberTags.filter((m) => !subjects.has(m)).map((m) => countryName(state, m)).join(", ")}
            </div>
            {subjects.size > 0 && <div className="vn-subject">Subjects: {[...subjects].map((m) => countryName(state, m) + " (annexed by " + countryName(state, vn?.dependencies[m]?.overlord) + ")").join(", ")}</div>}
            {[...f.memberTags].filter((m) => vn?.dependencies[m]?.type === "puppet").length > 0 && (
              <div className="vn-subject">Puppets: {f.memberTags.filter((m) => vn?.dependencies[m]?.type === "puppet").map((m) => countryName(state, m)).join(", ")}</div>
            )}
          </div>
        );
      })}
      {vn && Object.keys(vn.dependencies).length > 0 && (
        <>
          <h3>Dependent countries</h3>
          {Object.entries(vn.dependencies).map(([t, d]) => (
            <div className="vn-list-row" key={t}><span>{countryName(state, t)}</span><span>{d.type === "annexed" ? "annexed by " : d.type === "puppet" ? "puppet of " : "aligned with "}{countryName(state, d.overlord)}</span></div>
          ))}
        </>
      )}
      {vn?.final && (
        <>
          <h3>Final contest</h3>
          <FinalView state={state} />
        </>
      )}
    </div>
  );
}

function FinalView({ state }: { state: WorldState }) {
  const f = state.visualNovel?.final;
  if (!f) return null;
  const entrants = f.draw?.entrants ?? finalEntrants(state);
  const total = entrants.reduce((n, e) => n + e.weight, 0);
  return (
    <div className="vn-conflict">
      <p>{f.aName} against {f.bName}. {f.winner ? "Decided." : "The contest ends by a weighted draw."}</p>
      {entrants.map((e) => (
        <div key={e.id} className={"vn-faction" + (f.winner === e.id ? " winner" : "")}>
          <div className="vn-faction-head"><strong>{e.label}{f.winner === e.id ? " (winner)" : ""}</strong><span>{total ? Math.round((e.weight * 100) / total) : 0}%</span></div>
          <div className="muted">{e.detail}, weight {e.weight}</div>
        </div>
      ))}
      {f.draw && <div className="vn-draw">The draw landed on {f.draw.roll} of {f.draw.total}.</div>}
      {f.text && <p>{f.text}</p>}
    </div>
  );
}

function WarsDrawer({ state, onOpen }: { state: WorldState; onOpen: (id: string) => void }) {
  const vn = state.visualNovel;
  if (!vn) {
    const wars = state.storyWars;
    return (
      <div>
        <p className="muted">This saved game uses the earlier rules.</p>
        {state.wars.map((w, i) => <div className="vn-card" key={i}>{countryName(state, w.a)} and {countryName(state, w.b)}</div>)}
        {wars?.active.map((w) => <div className="vn-card" key={w.a + w.b + w.startDay}><strong>{countryName(state, w.a)} and {countryName(state, w.b)}</strong><p>{w.cause}</p></div>)}
        {wars?.resolved.slice(-5).reverse().map((w) => <div className="vn-card" key={"r" + w.a + w.b + w.startDay}><span className="muted">Ended {w.endDate}</span><p>{w.outcome}</p></div>)}
      </div>
    );
  }
  const active = vn.conflicts.filter((c) => !c.resolution).sort((a, b) => a.startDay - b.startDay);
  const resolved = vn.conflicts.filter((c) => c.resolution).sort((a, b) => b.resolution!.endDay - a.resolution!.endDay);
  return (
    <div>
      <h3>Ongoing conflicts</h3>
      {active.length === 0 && <p className="muted">No conflict is under way.</p>}
      {active.map((c) => (
        <div className="vn-card active-war" key={c.id} onClick={() => onOpen(c.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(c.id); } }} role="button" tabIndex={0}>
          <strong>{countryName(state, c.tag)}</strong> <span className="muted">{c.kind === "collapse" ? "civil war" : "regional crisis"}, day {state.tick - c.startDay}</span>
          <div className="muted">{c.factions.map((f) => f.name).join(", ")}</div>
          <div>{c.backers.length ? "Backers: " + c.backers.map((b) => countryName(state, b.tag)).join(", ") : "No foreign backers yet."}</div>
        </div>
      ))}
      <h3>Settled conflicts</h3>
      {resolved.length === 0 && <p className="muted">None yet.</p>}
      {resolved.slice(0, 20).map((c) => (
        <div className="vn-card active-war" key={c.id} onClick={() => onOpen(c.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(c.id); } }} role="button" tabIndex={0}>
          <strong>{countryName(state, c.tag)}</strong> <span className="muted">ended {c.resolution!.endDate}</span>
          <div>{c.resolution!.winnerName} won{c.resolution!.backer ? ", backed by " + countryName(state, c.resolution!.backer) : ""}.</div>
        </div>
      ))}
    </div>
  );
}

export { familyOf };
