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
    engineRef.current = makeEngine(nextSeed, playerTag, autoPause, modulesRef.current, scenarioRef.current);
    setSeed(nextSeed);
    setSeedDraft(String(nextSeed));
    setPlaying(false);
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
        onPlayPause={() => setPlaying((p) => !p)}
        onSpeed={setSpeed}
        onStep={(n) => { engine.step(n); bump(); }}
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
        onAutoPause={(value) => {
          setAutoPause(value);
          engine.setAutoPause(value);
          bump();
        }}
      />
      <div className="workspace">
        <WorldMap
          engine={engine}
          state={state}
          selectedTag={selectedTag}
          mode={mode}
          onMode={setMode}
          onSelect={setSelectedTag}
        />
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
