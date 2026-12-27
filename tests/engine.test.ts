import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { Mulberry32 } from "../src/engine/rng";
import { buildSyntheticWorld } from "../src/engine/synthetic";
import { focus, moduleOf, scenarioOf } from "./fixtures";

describe("rng", () => {
  it("replays the same sequence for the same seed", () => {
    const a = new Mulberry32(42);
    const b = new Mulberry32(42);
    const seqA = Array.from({ length: 8 }, () => a.next());
    const seqB = Array.from({ length: 8 }, () => b.next());
    expect(seqA).toEqual(seqB);
    const c = new Mulberry32(43);
    expect(c.next()).not.toEqual(seqA[0]);
  });
});

describe("conditions and effects", () => {
  it("evaluates flags, vars, wars, factions, regions, and random lists", () => {
    const usa = moduleOf({
      id: "usa",
      tag: "USA",
      startingFlags: ["start"],
      startingVars: { tension: 3 },
      focuses: [focus({
        id: "act",
        name: "Act",
        durationTicks: 1,
        effects: [
          { setFlag: "done" },
          { setGlobalFlag: "world" },
          { addVar: { var: "tension", value: 2 } },
          { setIdeology: "reformist_left" },
          { setLeader: "Ayanna Pressley" },
          { declareWar: { target: "RUS" } },
          { createFaction: { id: "green", name: "Atlantic Green" } },
          { joinFaction: { faction: "green", tag: "POR" } },
          { transferRegion: { region: "RUS_home", to: "USA" } },
          { setOpinion: { target: "POR", value: 40 } },
          { logChronicle: "A note" },
          { randomList: [
            { weight: 1, effects: [{ setFlag: "rolled" }] },
          ] },
        ],
      })],
    });
    const rus = moduleOf({ id: "rus", tag: "RUS" });
    const por = moduleOf({ id: "por", tag: "POR" });
    const engine = new SimulationEngine({
      seed: 7,
      modules: [usa, rus, por],
      scenario: scenarioOf(["USA", "RUS", "POR"], { USA: ["usa"], RUS: ["rus"], POR: ["por"] }),
    });

    expect(engine.evalCondition({ hasFlag: "start" }, "USA")).toBe(true);
    expect(engine.evalCondition({ varCompare: { var: "tension", op: ">=", value: 3 } }, "USA")).toBe(true);
    expect(engine.evalCondition({ dateBefore: "2025-01-02" }, "USA")).toBe(true);
    expect(engine.evalCondition({ allOf: [{ hasFlag: "start" }, { not: { hasFlag: "done" } }] }, "USA")).toBe(true);

    engine.step(2);
    const state = engine.snapshot();
    expect(state.countries.USA!.flags).toContain("done");
    expect(state.countries.USA!.flags).toContain("rolled");
    expect(state.globalFlags).toContain("world");
    expect(state.countries.USA!.vars.tension).toBe(5);
    expect(state.countries.USA!.ideology).toBe("reformist_left");
    expect(state.countries.USA!.leader).toBe("Ayanna Pressley");
    expect(engine.evalCondition({ atWarWith: "RUS" }, "USA")).toBe(true);
    expect(engine.evalCondition({ inFaction: "green" }, "USA")).toBe(true);
    expect(engine.evalCondition({ inFaction: "green" }, "POR")).toBe(true);
    expect(engine.evalCondition({ controlsRegion: "RUS_home" }, "USA")).toBe(true);
    expect(state.countries.USA!.opinions.POR).toBe(40);
    expect(state.chronicle.some((e) => e.text === "A note")).toBe(true);

    engine.applyEffects([{ makePeace: { target: "RUS" } }, { leaveFaction: true }, { clearFlag: "done" }, { clearGlobalFlag: "world" }], "USA");
    expect(engine.evalCondition({ atWarWith: "RUS" }, "USA")).toBe(false);
    expect(engine.evalCondition({ inFaction: "green" }, "USA")).toBe(false);
    expect(engine.snapshot().countries.USA!.flags).not.toContain("done");
    expect(engine.snapshot().globalFlags).not.toContain("world");
  });
});

describe("focuses", () => {
  it("honors AND/OR prerequisites, mutual exclusivity, and bypass", () => {
    const usa = moduleOf({
      id: "usa",
      tag: "USA",
      focuses: [
        focus({ id: "left", name: "Left", durationTicks: 1, mutuallyExclusive: ["right"], effects: [{ setFlag: "left" }] }),
        focus({ id: "right", name: "Right", durationTicks: 1, mutuallyExclusive: ["left"], aiWeight: { base: 0 } }),
        focus({ id: "alt", name: "Alt", durationTicks: 1, aiWeight: { base: 0 } }),
        focus({
          id: "join",
          name: "Join",
          durationTicks: 1,
          prereqs: [["left", "alt"]],
          effects: [{ setFlag: "joined" }],
        }),
        focus({
          id: "skip",
          name: "Skip",
          durationTicks: 20,
          prereqs: [["join"]],
          bypass: { hasFlag: "joined" },
          effects: [{ setFlag: "skipped" }],
        }),
      ],
    });
    const engine = new SimulationEngine({
      seed: 1,
      playerTag: "USA",
      autoPause: false,
      modules: [usa],
      scenario: scenarioOf(["USA"], { USA: ["usa"] }),
    });

    engine.step(1);
    expect(engine.availableFocuses("USA").map((f) => f.id).sort()).toEqual(["alt", "left", "right"]);
    expect(engine.chooseFocus("left")).toBe(true);
    engine.step(1);
    const afterLeft = engine.snapshot().countries.USA!;
    expect(afterLeft.completedFocuses).toContain("left");
    expect(engine.availableFocuses("USA").map((f) => f.id)).not.toContain("right");
    expect(engine.availableFocuses("USA").map((f) => f.id)).toContain("join");

    expect(engine.chooseFocus("join")).toBe(true);
    engine.step(1);
    const done = engine.snapshot().countries.USA!;
    expect(done.completedFocuses).toContain("join");
    expect(done.completedFocuses).toContain("skip");
    expect(done.flags).toContain("skipped");
  });

  it("lets the player choose a focus and pauses when auto-pause is on", () => {
    const usa = moduleOf({
      id: "usa",
      tag: "USA",
      focuses: [focus({ id: "a", name: "A", durationTicks: 2 })],
    });
    const engine = new SimulationEngine({
      seed: 1,
      playerTag: "USA",
      modules: [usa],
      scenario: scenarioOf(["USA"], { USA: ["usa"] }),
    });
    const first = engine.step(3);
    expect(first.paused).toBe(true);
    expect(first.pauseReason).toBe("player-focus");
    expect(engine.getPending().some((p) => p.kind === "focus")).toBe(true);
    expect(engine.chooseFocus("a")).toBe(true);
    engine.step(2);
    expect(engine.snapshot().countries.USA!.completedFocuses).toContain("a");
  });
});

describe("decisions", () => {
  it("applies cooldowns and timed removeEffects", () => {
    const usa = moduleOf({
      id: "usa",
      tag: "USA",
      startingVars: { pp: 10 },
      decisions: [{
        id: "mission",
        category: "politics",
        name: "Mission",
        description: "Timed",
        costVar: "pp",
        cost: 2,
        cooldownTicks: 5,
        durationTicks: 2,
        effects: [{ setFlag: "mission_on" }],
        removeEffects: [{ clearFlag: "mission_on" }, { setFlag: "mission_done" }],
        aiWeight: { base: 0 },
      }],
    });
    const engine = new SimulationEngine({
      seed: 1,
      playerTag: "USA",
      autoPause: false,
      modules: [usa],
      scenario: scenarioOf(["USA"], { USA: ["usa"] }),
    });
    expect(engine.takeDecision("mission")).toBe(true);
    expect(engine.snapshot().countries.USA!.vars.pp).toBe(8);
    expect(engine.snapshot().countries.USA!.flags).toContain("mission_on");
    expect(engine.takeDecision("mission")).toBe(false);
    engine.step(1);
    expect(engine.snapshot().countries.USA!.flags).toContain("mission_on");
    engine.step(1);
    const end = engine.snapshot().countries.USA!;
    expect(end.flags).not.toContain("mission_on");
    expect(end.flags).toContain("mission_done");
  });

  it("lets AI take a weighted decision", () => {
    const usa = moduleOf({
      id: "usa",
      tag: "USA",
      decisions: [{
        id: "ai_act",
        category: "politics",
        name: "AI Act",
        description: "Auto",
        cooldownTicks: 100,
        effects: [{ setFlag: "ai_acted" }],
        aiWeight: { base: 5 },
      }],
    });
    const engine = new SimulationEngine({
      seed: 2,
      modules: [usa],
      scenario: scenarioOf(["USA"], { USA: ["usa"] }),
    });
    engine.step(1);
    expect(engine.snapshot().countries.USA!.flags).toContain("ai_acted");
  });
});

describe("events", () => {
  it("fires triggered-only events once and queues player choices", () => {
    const usa = moduleOf({
      id: "usa",
      tag: "USA",
      events: [{
        id: "crisis",
        title: "Crisis",
        description: "A crisis",
        scope: "country",
        isTriggeredOnly: true,
        fireOnce: true,
        trigger: { hasFlag: "spark" },
        options: [
          { id: "calm", label: "Calm", effects: [{ setFlag: "calmed" }], aiChance: 1 },
          { id: "rage", label: "Rage", effects: [{ setFlag: "raged" }], aiChance: 1 },
        ],
      }],
    });
    const engine = new SimulationEngine({
      seed: 3,
      playerTag: "USA",
      modules: [usa],
      scenario: scenarioOf(["USA"], { USA: ["usa"] }),
    });
    engine.applyEffects([{ setFlag: "spark" }], "USA");
    const result = engine.step(1);
    expect(result.paused).toBe(true);
    expect(result.pauseReason).toBe("player-event");
    expect(engine.getPending().some((p) => p.kind === "event" && p.eventId === "crisis")).toBe(true);
    expect(engine.chooseEventOption("crisis", "calm")).toBe(true);
    expect(engine.snapshot().countries.USA!.flags).toContain("calmed");
    engine.step(2);
    const events = engine.snapshot().chronicle.filter((e) => e.kind === "event");
    expect(events).toHaveLength(1);
  });

  it("resolves AI MTTH events deterministically for the same seed", () => {
    const make = (seed: number) => {
      const usa = moduleOf({
        id: "usa",
        tag: "USA",
        events: [{
          id: "news",
          title: "News",
          description: "MTTH",
          scope: "global",
          fireOnce: true,
          mtthTicks: 2,
          options: [
            { id: "a", label: "A", effects: [{ setGlobalFlag: "news_a" }], aiChance: 1 },
            { id: "b", label: "B", effects: [{ setGlobalFlag: "news_b" }], aiChance: 1 },
          ],
        }],
      });
      const engine = new SimulationEngine({
        seed,
        modules: [usa],
        scenario: scenarioOf(["USA"], { USA: ["usa"] }),
      });
      engine.step(30);
      return engine.snapshot();
    };
    const a = make(99);
    const b = make(99);
    expect(a.chronicle).toEqual(b.chronicle);
    expect(a.globalFlags).toEqual(b.globalFlags);
    expect(a.firedGlobalEvents).toContain("news");
  });
});

describe("modules and snapshots", () => {
  it("swaps and stacks modules at runtime", () => {
    const base = moduleOf({
      id: "usa",
      tag: "USA",
      focuses: [focus({
        id: "open",
        name: "Open",
        durationTicks: 1,
        effects: [{ swapModule: "usa_alt" }],
      })],
    });
    const alt = moduleOf({
      id: "usa_alt",
      tag: "USA",
      startingIdeology: "alt",
      focuses: [focus({
        id: "alt_path",
        name: "Alt path",
        durationTicks: 1,
        effects: [{ stackModule: "usa_extra" }],
      })],
    });
    const extra = moduleOf({
      id: "usa_extra",
      tag: "USA",
      stackable: true,
      focuses: [focus({ id: "extra_path", name: "Extra", durationTicks: 1, effects: [{ setFlag: "extra_done" }] })],
    });
    const engine = new SimulationEngine({
      seed: 4,
      modules: [base, alt, extra],
      scenario: scenarioOf(["USA"], { USA: ["usa"] }),
    });
    engine.step(6);
    const country = engine.snapshot().countries.USA!;
    expect(country.moduleIds).toContain("usa_alt");
    expect(country.moduleIds).toContain("usa_extra");
    expect(country.completedFocuses).toContain("extra_path");
    expect(country.flags).toContain("extra_done");
    expect(engine.snapshot().chronicle.some((e) => e.kind === "module")).toBe(true);
  });

  it("restores a snapshot and continues identically", () => {
    const world = buildSyntheticWorld(4);
    const engine = new SimulationEngine({ seed: 11, modules: world.modules, scenario: world.scenario });
    engine.step(10);
    const snap = engine.snapshot();
    engine.step(15);
    const later = engine.snapshot();
    engine.restore(snap);
    engine.step(15);
    expect(engine.snapshot().chronicle).toEqual(later.chronicle);
    expect(engine.snapshot().countries).toEqual(later.countries);
  });

  it("runs observer mode without pending player choices", () => {
    const world = buildSyntheticWorld(3);
    const engine = new SimulationEngine({ seed: 5, playerTag: null, modules: world.modules, scenario: world.scenario });
    const result = engine.step(20);
    expect(result.paused).toBe(false);
    expect(engine.getPending()).toEqual([]);
    expect(engine.snapshot().tick).toBe(20);
  });
});

describe("performance", () => {
  it("simulates 100 countries for 365 ticks well under 500ms", () => {
    const world = buildSyntheticWorld(100);
    const engine = new SimulationEngine({ seed: 2025, playerTag: null, modules: world.modules, scenario: world.scenario });
    const start = performance.now();
    engine.step(365);
    const elapsed = performance.now() - start;
    console.log("BENCHMARK 100 countries x 365 ticks: " + elapsed.toFixed(2) + " ms");
    expect(engine.snapshot().tick).toBe(365);
    expect(Object.keys(engine.snapshot().countries)).toHaveLength(100);
    expect(elapsed).toBeLessThan(500);
  });
});
