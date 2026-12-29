import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { MAX_WAR_DAYS } from "../src/engine/wars";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";
import { buildRunSave, parseRunSave } from "../src/setup/saveFile";
import { compileClausewitzImport } from "../src/parser/browserImport";
import type { WorldState } from "../src/engine/state";

function make(seed: number, scenario = world2025Scenario, storyWars = true) {
  return new SimulationEngine({ seed, modules: world2025Modules, scenario, storyWars });
}

describe("bounded story wars", () => {
  it("starts and resolves wars within one year across 30 five-year runs", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const e = make(seed);
      let ended = 0;
      for (let t = 0; t < 1825; t++) {
        const before = e.state.chronicle.length;
        e.step(1);
        for (const entry of e.state.chronicle.slice(before)) {
          if (entry.kind === "peace") ended++;
          if (entry.kind === "war" || entry.kind === "peace") expect(entry.text).not.toContain("—");
        }
        for (const w of e.state.storyWars!.active) {
          expect(e.state.tick - w.startDay).toBeLessThan(MAX_WAR_DAYS + 1);
          expect(e.state.tick).toBeLessThanOrEqual(w.deadlineDay);
        }
      }
      expect(ended).toBeGreaterThan(0);
      for (const w of e.state.storyWars!.resolved) {
        expect(w.endDay - w.startDay).toBeLessThanOrEqual(MAX_WAR_DAYS);
        expect(w.outcome.length).toBeGreaterThan(20);
        kinds.add(w.winner === null ? "settlement" : w.winner === w.a ? "attacker" : "defender");
      }
    }
    expect([...kinds].sort()).toEqual(["attacker", "defender", "settlement"]);
  }, 60000);

  it("is deterministic and resumes identically after saving", () => {
    const a = make(4);
    const b = make(4);
    a.step(100);
    b.step(100);
    expect(a.snapshot()).toEqual(b.snapshot());
    const parsed = parseRunSave(JSON.stringify(buildRunSave(world2025Scenario, world2025Modules, a.exportSave())));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const c = make(4, world2025Scenario, false);
    c.loadSave(parsed.save);
    a.step(500);
    c.step(500);
    b.step(500);
    expect(c.snapshot()).toEqual(a.snapshot());
    expect(a.snapshot()).toEqual(b.snapshot());
    const historical = a.materialize(a.history[0]!);
    expect(historical.storyWars!.active).toEqual([]);
  });

  it("forces an outcome at the deadline on daily and weekly scenarios", () => {
    for (const tickUnit of ["day", "week"] as const) {
      const scenario = structuredClone(world2025Scenario);
      scenario.tickUnit = tickUnit;
      scenario.wars = [{ attackerTag: "USA", defenderTag: "CHN" }];
      for (let seed = 1; seed <= 5; seed++) {
        const e = make(seed, scenario);
        e.step(1);
        const war = e.state.storyWars!.active[0]!;
        // Move this war to the edge of its deadline.
        war.startDay = e.state.tick * (tickUnit === "week" ? 7 : 1) - (tickUnit === "week" ? 357 : 364);
        war.deadlineDay = war.startDay + MAX_WAR_DAYS;
        e.step(1);
        const result = e.state.storyWars!.resolved.find((w) => w.a === "USA" && w.b === "CHN");
        expect(result).toBeDefined();
        expect(result!.endDay - result!.startDay).toBeLessThanOrEqual(MAX_WAR_DAYS);
      }
    }
  });

  it("tracks wars declared and ended by module effects", () => {
    const e = make(1);
    e.applyEffects([{ declareWar: { target: "CHN" } }], "USA");
    expect(e.state.storyWars!.active).toHaveLength(1);
    e.applyEffects([{ makePeace: { target: "CHN" } }], "USA");
    expect(e.state.storyWars!.active).toHaveLength(0);
    expect(e.state.storyWars!.resolved).toHaveLength(1);
    expect(e.state.wars).toHaveLength(0);
  });
});

describe("saves from main 4b87a3d", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/main-4b87a3d-save.json", import.meta.url), "utf8")) as {
    save: unknown;
    continued: WorldState;
  };

  function load() {
    // Represents the JSON previously stored under alt-history-quick-save.
    const storage = new Map([["alt-history-quick-save", JSON.stringify(fixture.save)]]);
    const parsed = parseRunSave(storage.get("alt-history-quick-save")!);
    if (!parsed.ok) throw new Error(parsed.error);
    const e = new SimulationEngine({
      seed: parsed.save.state.seed,
      playerTag: parsed.save.state.playerTag,
      modules: parsed.save.modules,
      scenario: parsed.save.scenario,
      storyWars: true,
    });
    e.loadSave(parsed.save);
    return { e, save: parsed.save };
  }

  it("loads an old quick save and preserves its original continuation", () => {
    const { e } = load();
    expect(e.state.storyWars).toBeUndefined();
    while (e.state.tick < fixture.continued.tick) {
      const p = e.state.pending[0];
      if (p?.kind === "focus") e.chooseFocus(p.options[0]!);
      else if (p?.kind === "event") e.chooseEventOption(p.eventId, p.options[0]!.id);
      else e.step(1);
    }
    expect(e.snapshot()).toEqual(fixture.continued);
    e.restoreCheckpoint(0);
    expect(e.state.tick).toBe(12);
    expect(e.state.storyWars).toBeUndefined();
  });

  it("lets an old save enable story wars and resolves its existing war", () => {
    const { e } = load();
    e.loadSave({
      ...e.exportSave(),
      state: { ...e.snapshot(), playerTag: null, pending: [] },
    });
    const tick = e.state.tick;
    e.enableWarStories();
    expect(e.state.storyWars!.active).toHaveLength(1);
    e.step(MAX_WAR_DAYS);
    expect(e.state.storyWars!.resolved.some((w) => w.a === "USA" && w.b === "CHN" && w.startDay === tick)).toBe(true);
  });

  it("works with an unchanged Clausewitz import", () => {
    const source = readFileSync(new URL("./fixtures/sample_hoi4_focus.txt", import.meta.url), "utf8");
    const preview = compileClausewitzImport({ focusSource: source, targetTag: "USA", moduleId: "imported-usa", moduleName: "Imported USA" });
    expect(preview.ok).toBe(true);
    const scenario = structuredClone(world2025Scenario);
    scenario.countrySlots[0]!.moduleIds = ["imported-usa"];
    scenario.wars = [{ attackerTag: "USA", defenderTag: "CHN" }];
    const e = new SimulationEngine({ seed: 2, modules: [...world2025Modules, preview.module!], scenario, storyWars: true });
    e.step(400);
    expect(e.state.storyWars!.resolved.length).toBeGreaterThan(0);
  });
});

