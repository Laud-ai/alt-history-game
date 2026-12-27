import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { extractEvents } from "../src/parser/eventExtractor";
import { extractDecisions } from "../src/parser/decisionExtractor";
import { compileHoi4Mod } from "../src/parser/modCompiler";
import { parseLocalization } from "../src/parser/localization";
import { validateCountryModule } from "../src/schema/validate";
import { SimulationEngine } from "../src/engine/engine";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";
import { buildRunSave, parseRunSave } from "../src/setup/saveFile";

const eventsText = readFileSync(new URL("./fixtures/sample_hoi4_events.txt", import.meta.url), "utf8");
const decisionsText = readFileSync(new URL("./fixtures/sample_hoi4_decisions.txt", import.meta.url), "utf8");
const focusText = readFileSync(new URL("./fixtures/sample_hoi4_focus.txt", import.meta.url), "utf8");
const locText = readFileSync(new URL("./fixtures/sample_l_english.yml", import.meta.url), "utf8");

describe("m6 clausewitz compiler and timeline saves", () => {
  it("extracts events and decisions from HOI4 fixtures", () => {
    const loc = parseLocalization(locText);
    const events = extractEvents(eventsText, loc);
    expect(events.events.map((event) => event.id)).toEqual(["sample_usa.1", "sample_news.1"]);
    expect(events.events[0]!.title).toBe("Settlement Debate");
    expect(events.events[0]!.options).toHaveLength(2);
    expect(events.events[0]!.isTriggeredOnly).toBe(true);
    expect(events.events[1]!.scope).toBe("global");
    expect(events.events[1]!.mtthTicks).toBe(40);
    expect(events.rawClauses["sample_usa.1"]?.trigger).toBeTruthy();

    const decisions = extractDecisions(decisionsText, loc);
    expect(decisions.decisions.map((decision) => decision.id)).toEqual(["sample_usa_rally", "sample_usa_watch"]);
    expect(decisions.decisions[0]!.name).toBe("Settlement Rally");
    expect(decisions.decisions[0]!.cost).toBe(25);
    expect(decisions.decisions[1]!.durationTicks).toBe(14);
    expect(decisions.decisions[1]!.cooldownTicks).toBe(45);
    expect(decisions.rawClauses.sample_usa_watch?.removeEffect).toBeTruthy();
  });

  it("compiles a distill bundle with a valid module and raw clauses", () => {
    const bundle = compileHoi4Mod({
      tag: "USA",
      id: "sample-usa",
      name: "Sample USA",
      focusSources: [focusText],
      eventSources: [eventsText],
      decisionSources: [decisionsText],
      localizationSources: [locText],
    });
    expect(validateCountryModule(bundle.module).errors).toEqual([]);
    expect(bundle.stats.events).toBe(2);
    expect(bundle.stats.decisions).toBe(2);
    expect(Object.keys(bundle.rawClauses.focuses).length).toBeGreaterThan(0);
    expect(bundle.rawClauses.events["sample_usa.1"]).toBeTruthy();
    expect(bundle.rawClauses.decisions.sample_usa_rally).toBeTruthy();
  });

  it("runs the parse:hoi4 CLI and writes a valid bundle", () => {
    const out = "/tmp/m6-cli-bundle.json";
    execFileSync("npm", [
      "run",
      "parse:hoi4",
      "--",
      "--tag", "USA",
      "--id", "sample-usa",
      "--name", "Sample USA",
      "--focus", "tests/fixtures/sample_hoi4_focus.txt",
      "--events", "tests/fixtures/sample_hoi4_events.txt",
      "--decisions", "tests/fixtures/sample_hoi4_decisions.txt",
      "--loc", "tests/fixtures/sample_l_english.yml",
      "--out", out,
    ], { cwd: new URL("..", import.meta.url).pathname, stdio: "pipe" });
    const bundle = JSON.parse(readFileSync(out, "utf8"));
    expect(validateCountryModule(bundle.module).errors).toEqual([]);
    expect(bundle.module.events).toHaveLength(2);
    expect(bundle.module.decisions).toHaveLength(2);
  });

  it("round-trips a save and continues deterministically", () => {
    const engine = new SimulationEngine({
      seed: 2025,
      playerTag: null,
      autoPause: false,
      modules: world2025Modules,
      scenario: world2025Scenario,
    });
    engine.step(40);
    const saved = buildRunSave(world2025Scenario, world2025Modules, engine.exportSave());
    const parsed = parseRunSave(JSON.stringify(saved));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    engine.step(30);
    const future = engine.snapshot();

    const restored = new SimulationEngine({
      seed: 1,
      playerTag: null,
      autoPause: false,
      modules: parsed.save.modules,
      scenario: parsed.save.scenario,
    });
    restored.loadSave({
      kind: "alt-history-save",
      version: 1,
      state: parsed.save.state,
      history: parsed.save.history,
    });
    restored.step(30);
    expect(restored.snapshot()).toEqual(future);
  });

  it("records timeline snapshots and branches from an earlier checkpoint", () => {
    const engine = new SimulationEngine({
      seed: 77,
      playerTag: null,
      autoPause: false,
      modules: world2025Modules,
      scenario: world2025Scenario,
    });
    engine.step(90);
    engine.captureCheckpoint();
    expect(engine.history[0]!.tick).toBe(0);
    expect(engine.history.length).toBeGreaterThan(3);
    const checkpoint = engine.history.find((snap) => snap.tick === 28) ?? engine.history[2]!;
    const branchTick = checkpoint.tick;
    engine.restore(checkpoint.state);
    engine.truncateHistoryAfter(branchTick);
    expect(engine.state.tick).toBe(branchTick);
    expect(engine.history.every((snap) => snap.tick <= branchTick)).toBe(true);
    engine.step(10);
    expect(engine.state.tick).toBe(branchTick + 10);
  });
});
