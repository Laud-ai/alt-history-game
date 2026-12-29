import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { advanceStoryChoices } from "../src/engine/storyChoices";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";
import { buildRunSave, parseRunSave } from "../src/setup/saveFile";
import type { PendingEventChoice } from "../src/engine/state";

function make(seed = 3, war = false) {
  const scenario = structuredClone(world2025Scenario);
  if (war) scenario.wars = [{ attackerTag: "PRT", defenderTag: "FRA" }];
  return new SimulationEngine({ seed, playerTag: "PRT", modules: world2025Modules, scenario, storyWars: true, storyChoices: true });
}

function answer(e: SimulationEngine, option = 0) {
  const p = e.state.pending[0];
  if (!p) return;
  if (p.kind === "focus") e.chooseFocus(p.options[0]!);
  else e.chooseEventOption(p.eventId, p.options[option % p.options.length]!.id);
}

function advance(e: SimulationEngine, end: number, observe?: (e: SimulationEngine) => void) {
  while (e.state.tick < end) {
    while (e.state.pending.length) answer(e);
    e.step(1);
    observe?.(e);
  }
}

function story(e: SimulationEngine): PendingEventChoice | undefined {
  return e.state.pending.find((p): p is PendingEventChoice => p.kind === "event" && p.eventId.startsWith("story_choice_"));
}

describe("continuing player story", () => {
  it("offers spaced, nonrepeating choices throughout five years without stacking", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const e = new SimulationEngine({
        seed, playerTag: world2025Scenario.countrySlots[seed - 1]!.tag,
        modules: world2025Modules, scenario: world2025Scenario,
        storyWars: true, storyChoices: true,
      });
      (e as unknown as { recordSnapshot: () => void }).recordSnapshot = () => {};
      let last = 0;
      let lastTemplate: string | null = null;
      const years = [0, 0, 0, 0, 0];
      advance(e, 1825, (engine) => {
        const p = story(engine);
        if (p) {
          const current = engine.state.storyChoices!.current!;
          const tick = engine.state.tick;
          if (last) {
            expect(tick - last).toBeGreaterThanOrEqual(60);
            expect(tick - last).toBeLessThanOrEqual(90);
          }
          expect(current.template).not.toBe(lastTemplate);
          expect(p.options.length).toBeGreaterThanOrEqual(2);
          expect(p.options.length).toBeLessThanOrEqual(3);
          for (const o of p.options) expect(o.tooltip?.length ?? 0).toBeGreaterThan(10);
          last = tick;
          lastTemplate = current.template;
          const y = Math.floor((tick - 1) / 365);
          years[y] = years[y]! + 1;
        }
        for (const w of engine.state.storyWars!.active) expect(engine.state.tick - w.startDay).toBeLessThanOrEqual(365);
      });
      for (const count of years) expect(count).toBeGreaterThanOrEqual(4);
    }

    const e = make();
    answer(e);
    e.setAutoPause(false);
    advance(e, 60);
    if (!story(e)) {
      e.state.pending = [];
      e.state.storyChoices!.nextDay = e.state.tick;
      advanceStoryChoices(e.state);
    }
    const id = story(e)!.eventId;
    e.step(120);
    expect(e.state.pending.filter((p) => p.kind === "event" && p.eventId.startsWith("story_choice_"))).toHaveLength(1);
    expect(story(e)!.eventId).toBe(id);
  }, 60000);

  it("changes war odds and duration according to the player's choice", () => {
    const wins: Record<string, number> = { push: 0, hold: 0, terms: 0 };
    const days: Record<string, number> = { push: 0, hold: 0, terms: 0 };
    for (const choice of ["push", "hold", "terms"] as const) {
      for (let seed = 1; seed <= 24; seed++) {
        const e = make(seed, true);
        e.step(1);
        e.state.pending = [];
        e.state.storyChoices!.nextDay = 1;
        advanceStoryChoices(e.state);
        const p = story(e)!;
        expect(e.state.storyChoices!.current!.war).toBeDefined();
        expect(e.chooseEventOption(p.eventId, choice)).toBe(true);
        if (choice === "push") expect(e.state.storyWars!.active[0]!.policy!.advantage).toBeGreaterThan(0);
        e.setPlayerTag(null);
        while (!e.state.storyWars!.resolved.some((w) => w.a === "PRT" && w.b === "FRA" && w.startDay === 0) && e.state.tick <= 365) e.step(1);
        const result = e.state.storyWars!.resolved.find((w) => w.a === "PRT" && w.b === "FRA" && w.startDay === 0)!;
        expect(result).toBeDefined();
        expect(result.endDay).toBeLessThanOrEqual(365);
        if (result.winner === "PRT") wins[choice]!++;
        days[choice]! += result.endDay;
      }
    }
    expect(wins.push!).toBeGreaterThan(wins.hold!);
    expect(days.terms).toBe(24);
  }, 60000);

  it("forces a war to end by day 365 even after repeated offensives", () => {
    const e = make(2, true);
    e.step(1);
    const war = e.state.storyWars!.active[0]!;
    war.policy = { tag: "PRT", advantage: 0.3, settlement: -0.1, earlyChance: 0 };
    e.setPlayerTag(null);
    e.state.pending = [];
    e.step(364);
    const result = e.state.storyWars!.resolved.find((w) => w.a === "PRT" && w.b === "FRA" && w.startDay === 0);
    expect(result?.endDay).toBe(365);
  });

  it("is deterministic across saving, loading, and timeline replay", () => {
    const a = make(5, true);
    const b = make(5, true);
    advance(a, 60);
    advance(b, 60);
    expect(story(a)).toBeDefined();
    expect(a.snapshot()).toEqual(b.snapshot());

    const parsed = parseRunSave(JSON.stringify(buildRunSave(world2025Scenario, world2025Modules, a.exportSave())));
    if (!parsed.ok) throw new Error(parsed.error);
    const c = make(5, true);
    c.loadSave(parsed.save);
    const checkpoint = c.history.findIndex((h) => h.tick === c.state.tick);
    advance(a, 500);
    advance(c, 500);
    expect(c.snapshot()).toEqual(a.snapshot());

    c.restoreCheckpoint(checkpoint);
    advance(c, 500);
    expect(c.snapshot()).toEqual(a.snapshot());
  });

  it("loads a save from b0de82c and allows the ongoing story to be enabled", () => {
    const parsed = parseRunSave(readFileSync(new URL("./fixtures/b0de82c-save.json", import.meta.url), "utf8"));
    if (!parsed.ok) throw new Error(parsed.error);
    const e = new SimulationEngine({ modules: parsed.save.modules, scenario: parsed.save.scenario, storyWars: true, storyChoices: true });
    e.loadSave(parsed.save);
    expect(e.state).toEqual(parsed.save.state);
    expect(e.state.storyChoices).toBeUndefined();
    advance(e, 70);
    expect(e.state.storyChoices).toBeUndefined();
    expect(e.state.storyWars!.reducedRate).toBeUndefined();

    e.enableContinuingStory();
    expect(e.state.storyChoices).toBeDefined();
    advance(e, 135);
    expect(e.state.storyChoices!.count).toBeGreaterThan(0);
  });
});
