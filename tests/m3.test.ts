import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { validateCountryModule, validateScenario } from "../src/schema/validate";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";

const starters = world2025Modules.filter((m) => m.id.endsWith("-2025"));

describe("m3 starter modules", () => {
  it("validates all modules and the 2025 world scenario", () => {
    expect(world2025Modules.length).toBeGreaterThanOrEqual(7);
    for (const mod of world2025Modules) {
      const result = validateCountryModule(mod, { knownModuleIds: world2025Modules.map((m) => m.id) });
      expect(result.errors, mod.id).toEqual([]);
    }
    const scenario = validateScenario(world2025Scenario, { knownModuleIds: world2025Modules.map((m) => m.id) });
    expect(scenario.errors).toEqual([]);
    expect(world2025Scenario.countrySlots.map((s) => s.tag).sort()).toEqual(["BEL", "BRA", "CHN", "DEU", "FRA", "GBR", "ITA", "MEX", "POL", "PRT", "RUS", "USA"]);
  });

  it("gives each starter 14 to 16 focuses, 4 to 5 decisions, and 4 to 5 events, with unique coordinates", () => {
    expect(starters).toHaveLength(12);
    for (const mod of starters) {
      expect(mod.focuses.length).toBeGreaterThanOrEqual(14);
      expect(mod.focuses.length).toBeLessThanOrEqual(16);
      expect(mod.decisions.length).toBeGreaterThanOrEqual(4);
      expect(mod.decisions.length).toBeLessThanOrEqual(5);
      expect(mod.events.length).toBeGreaterThanOrEqual(4);
      expect(mod.events.length).toBeLessThanOrEqual(5);
      expect(mod.decisions.some((d) => (d.durationTicks ?? 0) > 0 && (d.removeEffects?.length ?? 0) > 0)).toBe(true);
      expect(mod.focuses.every((f) => !!f.icon)).toBe(true);
      const seen = new Set<string>();
      for (const focus of mod.focuses) {
        const key = focus.x + "," + focus.y;
        expect(seen.has(key), mod.id + " overlap " + key).toBe(false);
        seen.add(key);
      }
    }
  });

  it("diverges across seeds and fires focuses, events, and factions", () => {
    const signatures: string[] = [];
    for (const seed of [11, 29, 47, 83, 101]) {
      const engine = new SimulationEngine({
        seed,
        playerTag: null,
        modules: world2025Modules,
        scenario: world2025Scenario,
      });
      engine.step(240);
      const state = engine.snapshot();
      expect(state.tick).toBe(240);
      const focuses = state.chronicle.filter((e) => e.kind === "focus").length;
      const events = state.chronicle.filter((e) => e.kind === "event").length;
      expect(focuses).toBeGreaterThan(0);
      expect(events).toBeGreaterThan(0);
      const ideologies = Object.values(state.countries).map((c) => c.tag + ":" + c.ideology + ":" + (c.factionId ?? "-") + ":" + c.moduleIds.join("+")).sort().join("|");
      signatures.push(ideologies + "#" + state.chronicle.length + "#" + state.globalFlags.slice().sort().join(","));
    }
    const unique = new Set(signatures);
    console.log("M3 seed signatures:\n" + signatures.join("\n"));
    expect(unique.size).toBeGreaterThan(1);
  });

  it("can stack the crisis and fifth empire bonus modules", () => {
    const engine = new SimulationEngine({
      seed: 7,
      playerTag: null,
      modules: world2025Modules,
      scenario: world2025Scenario,
    });
    engine.applyEffects([{ stackModule: "usa-fracture-crisis" }], "USA");
    engine.applyEffects([{ stackModule: "prt-fifth-empire-bonus" }], "PRT");
    const state = engine.snapshot();
    expect(state.countries.USA!.moduleIds).toContain("usa-fracture-crisis");
    expect(state.countries.PRT!.moduleIds).toContain("prt-fifth-empire-bonus");
    expect(engine.focusesOf("USA").some((f) => f.id === "usa_crisis_governors")).toBe(true);
    expect(engine.focusesOf("PRT").some((f) => f.id === "prt_bonus_return")).toBe(true);
  });
});
