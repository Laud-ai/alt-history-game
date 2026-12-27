import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { filterChronicle } from "../src/engine/chronicle";
import { validateCountryModule, validateScenario } from "../src/schema/validate";
import { demoModules, demoScenario } from "../src/data/demoScenario";
import { focus, moduleOf, scenarioOf } from "./fixtures";

describe("m2 engine fixes", () => {
  it("keeps UI availability queries from advancing the seeded RNG", () => {
    const usa = moduleOf({
      id: "usa",
      tag: "USA",
      focuses: [focus({
        id: "chance",
        name: "Chance",
        available: { randomChance: 0.5 },
      })],
      decisions: [{
        id: "maybe",
        category: "test",
        name: "Maybe",
        description: "Random",
        available: { randomChance: 0.5 },
        effects: [],
        aiWeight: { base: 1 },
      }],
    });
    const engine = new SimulationEngine({
      seed: 123,
      modules: [usa],
      scenario: scenarioOf(["USA"], { USA: ["usa"] }),
    });
    const before = engine.snapshot().rngState;
    engine.getAvailableFocuses("USA");
    engine.getAvailableDecisions("USA");
    engine.peekCondition({ randomChance: 0.2 }, "USA");
    expect(engine.snapshot().rngState).toBe(before);

    engine.availableFocuses("USA");
    expect(engine.snapshot().rngState).not.toBe(before);
  });

  it("marks routine decisions separately from major chronicle entries", () => {
    const engine = new SimulationEngine({
      seed: 2025,
      modules: demoModules,
      scenario: demoScenario,
    });
    engine.step(40);
    const entries = engine.snapshot().chronicle;
    expect(entries.some((e) => e.kind === "decision" && e.importance === "routine")).toBe(true);
    expect(entries.some((e) => e.kind === "focus" && e.importance === "major")).toBe(true);
    const major = filterChronicle(entries, "major");
    expect(major.every((e) => e.importance === "major")).toBe(true);
    expect(major.some((e) => e.kind === "decision")).toBe(false);
    expect(filterChronicle(entries, "all").length).toBe(entries.length);
    expect(filterChronicle(entries, "focuses").every((e) => e.kind === "focus")).toBe(true);
  });

  it("validates the demo modules and scenario", () => {
    for (const mod of demoModules) {
      const result = validateCountryModule(mod);
      expect(result.errors).toEqual([]);
    }
    const scenario = validateScenario(demoScenario, { knownModuleIds: demoModules.map((m) => m.id) });
    expect(scenario.errors).toEqual([]);
    expect(demoModules).toHaveLength(3);
    for (const mod of demoModules) {
      expect(mod.focuses.length).toBeGreaterThanOrEqual(6);
      expect(mod.focuses.length).toBeLessThanOrEqual(8);
    }
  });
});
