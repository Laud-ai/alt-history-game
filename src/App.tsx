import { useEffect, useRef, useState } from "react";
import { SimulationEngine } from "./engine/engine";
import type { ChronicleFilter } from "./engine/chronicle";
import { world2025Modules, world2025Scenario } from "./data/world2025";
import { TopBar, type Speed } from "./components/TopBar";
import { WorldMap, type MapMode } from "./components/WorldMap";
import { CountryPanel } from "./components/CountryPanel";
import { ChroniclePanel } from "./components/ChroniclePanel";
import { EventModal } from "./components/EventModal";
import { FocusTreeViewer } from "./components/FocusTreeViewer";
import { ModuleManagerModal } from "./components/ModuleManagerModal";
import { TimelineBar } from "./components/TimelineBar";
import { WarStories } from "./components/WarStories";
import type { WorldState } from "./engine/state";
import { buildRunSave, parseRunSave, type RunSave } from "./setup/saveFile";
import type { CountryModule, ScenarioDefinition } from "./schema/types";
import { cloneJson } from "./setup/worldSetup";
import "./styles.css";

function makeEngine(
  seed: number,
  playerTag: string | null,
  autoPause: boolean,
  modules: CountryModule[],
  scenario: ScenarioDefinition,
) {
  return new SimulationEngine({
    seed,
    playerTag,
    autoPause,
    modules,
    scenario,
    storyWars: true,
    storyChoices: true,
  });
}

const SPEED_TICKS: Record<Speed, number> = { "1x": 1, "2x": 2, "5x": 5, max: 20 };
const SPEED_MS: Record<Speed, number> = { "1x": 700, "2x": 450, "5x": 280, max: 80 };

export function App() {
  const modulesRef = useRef<CountryModule[]>(cloneJson(world2025Modules));
  const scenarioRef = useRef<ScenarioDefinition>(cloneJson(world2025Scenario));
  const engineRef = useRef<SimulationEngine>(makeEngine(2025, null, true, modulesRef.current, scenarioRef.current));
  const [setupOpen, setSetupOpen] = useState(false);
  const [registry, setRegistry] = useState<CountryModule[]>(modulesRef.current);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>("1x");
  const [seed, setSeed] = useState(2025);
  const [seedDraft, setSeedDraft] = useState("2025");
  const [selectedTag, setSelectedTag] = useState<string | null>("USA");
  const [mode, setMode] = useState<MapMode>("political");
  const [autoPause, setAutoPause] = useState(true);
  const [filter, setFilter] = useState<ChronicleFilter>("major");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [focusOverlay, setFocusOverlay] = useState(false);
  const liveRef = useRef<WorldState | null>(null);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [saveNotice, setSaveNotice] = useState("");

  const engine = engineRef.current;
  const state = engine.snapshot();

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const result = engineRef.current.step(SPEED_TICKS[speed]);
      if (result.paused) setPlaying(false);
      bump();
    }, SPEED_MS[speed]);
    return () => window.clearInterval(id);
  }, [playing, speed]);

  function resetWith(nextSeed: number, playerTag = engineRef.current.state.playerTag) {
    liveRef.current = null;
    setHistoryIndex(null);
    engineRef.current = makeEngine(nextSeed, playerTag, autoPause, modulesRef.current, scenarioRef.current);
    setSeed(nextSeed);
    setSeedDraft(String(nextSeed));
    setPlaying(false);
    bump();
  }


  function downloadSave(save: RunSave) {
    const blob = new Blob([JSON.stringify(save, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "alt-history-run-tick-" + save.state.tick + ".json";
    link.click();
    URL.revokeObjectURL(url);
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
    const next = makeEngine(save.state.seed, save.state.playerTag, autoPause, save.modules, save.scenario);
    next.loadSave({ kind: "alt-history-save", version: 1, state: save.state, history: save.history });
    engineRef.current = next;
    liveRef.current = null;
    setHistoryIndex(null);
    setSeed(save.state.seed);
    setSeedDraft(String(save.state.seed));
    setPlaying(false);
    setSaveNotice("Loaded run at tick " + save.state.tick + ".");
    bump();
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
    setSaveNotice("Branched from tick " + engineRef.current.state.tick + ".");
    bump();
  }

  const pendingEvent = state.pending.find((p) => p.kind === "event");
  const eventQueue = state.pending.filter((p) => p.kind === "event");
  const eventDef = pendingEvent && pendingEvent.kind === "event"
    ? [...engine.modules.values()].flatMap((m) => m.events).find((e) => e.id === pendingEvent.eventId)
    : undefined;

  return (
    <div className="app">
      <TopBar
        date={state.date}
        tick={state.tick}
        playing={playing}
        speed={speed}
        seed={seed}
        seedDraft={seedDraft}
        playerTag={state.playerTag}
        selectedTag={selectedTag}
        autoPause={autoPause}
        onPlayPause={() => { if (historyIndex !== null) return; setPlaying((p) => !p); }}
        onSpeed={setSpeed}
        onStep={(n) => { if (historyIndex !== null) return; engine.step(n); bump(); }}
        onSeedDraft={setSeedDraft}
        onNewSeed={() => {
          const parsed = Number(seedDraft);
          resetWith(Number.isFinite(parsed) ? parsed : seed);
        }}
        onReset={() => resetWith(seed)}
        onObserver={() => { engine.setPlayerTag(null); bump(); }}
        onPlaySelected={() => {
          if (!selectedTag) return;
          engine.setPlayerTag(selectedTag);
          bump();
        }}
        onOpenSetup={() => setSetupOpen(true)}
        onSaveRun={() => downloadSave(currentSave())}
        onLoadRun={(file) => {
          const reader = new FileReader();
          reader.onload = () => {
            const parsed = parseRunSave(String(reader.result ?? ""));
            if (!parsed.ok) {
              setSaveNotice(parsed.error);
              return;
            }
            applySave(parsed.save);
          };
          reader.readAsText(file);
        }}
        onQuickSave={() => {
          try {
            localStorage.setItem("alt-history-quick-save", JSON.stringify(currentSave()));
            setSaveNotice("Quick save stored.");
          } catch {
            setSaveNotice("Quick save failed because browser storage is full or unavailable. Your previous quick save is unchanged. Use Save Run to download the game.");
          }
          bump();
        }}
        onQuickLoad={() => {
          const text = localStorage.getItem("alt-history-quick-save");
          if (!text) {
            setSaveNotice("No quick save stored.");
            bump();
            return;
          }
          const parsed = parseRunSave(text);
          if (!parsed.ok) {
            setSaveNotice(parsed.error);
            bump();
            return;
          }
          applySave(parsed.save);
        }}
        onAutoPause={(value) => {
          setAutoPause(value);
          engine.setAutoPause(value);
          bump();
        }}
      />
      <div className="workspace">
        <div className="map-column">
        <WorldMap
          engine={engine}
          state={state}
          selectedTag={selectedTag}
          mode={mode}
          onMode={setMode}
          onSelect={setSelectedTag}
        />
        <WarStories
          state={state}
          readOnly={historyIndex !== null}
          onEnable={() => { engine.enableContinuingStory(); bump(); }}
        />
        <TimelineBar
          checkpoints={engine.history}
          index={historyIndex ?? Math.max(0, engine.history.length - 1)}
          viewingHistory={historyIndex !== null}
          inspectedDate={state.date}
          liveDate={liveRef.current?.date ?? state.date}
          onIndex={scrubTo}
          onReturnLive={returnToLive}
          onBranch={branchFromHere}
        />
        {saveNotice && <div className="muted save-notice">{saveNotice}</div>}
        </div>
        <CountryPanel
          engine={engine}
          state={state}
          tag={selectedTag}
          onStartFocus={(id) => { engine.chooseFocus(id); bump(); }}
          onEnact={(id) => { engine.takeDecision(id, selectedTag); bump(); }}
          onExpandFocus={() => setFocusOverlay(true)}
        />
      </div>
      <ChroniclePanel
        entries={state.chronicle}
        filter={filter}
        selectedOnly={selectedOnly}
        selectedTag={selectedTag}
        onFilter={setFilter}
        onSelectedOnly={setSelectedOnly}
        onSelectTag={setSelectedTag}
      />
      {pendingEvent && pendingEvent.kind === "event" && (
        <EventModal
          pending={pendingEvent}
          event={eventDef}
          queueCount={eventQueue.length}
          onChoose={(optionId) => {
            engine.chooseEventOption(pendingEvent.eventId, optionId);
            bump();
          }}
        />
      )}
      {setupOpen && (
        <ModuleManagerModal
          modules={registry}
          scenario={scenarioRef.current}
          seed={seed}
          onClose={() => setSetupOpen(false)}
          onRegistryChange={(next) => {
            modulesRef.current = next;
            setRegistry(next);
          }}
          onInspectCountry={(tag) => {
            setSelectedTag(tag);
            setSetupOpen(false);
            setFocusOverlay(true);
          }}
          onApply={(nextScenario, nextModules) => {
            scenarioRef.current = nextScenario;
            modulesRef.current = nextModules;
            setRegistry(nextModules);
            engineRef.current = makeEngine(seed, engineRef.current.state.playerTag, autoPause, nextModules, nextScenario);
            setPlaying(false);
            bump();
          }}
        />
      )}
      {focusOverlay && selectedTag && state.countries[selectedTag] && (
        <div className="overlay">
          <div className="tabs">
            <strong>Focus Tree: {state.countries[selectedTag]!.name}</strong>
            <button onClick={() => setFocusOverlay(false)}>Close</button>
          </div>
          <FocusTreeViewer
            engine={engine}
            tag={selectedTag}
            country={state.countries[selectedTag]!}
            playerMode={state.playerTag === selectedTag}
            onStart={(id) => { engine.chooseFocus(id); bump(); }}
          />
        </div>
      )}
    </div>
  );
}
