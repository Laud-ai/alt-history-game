import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { validateCountryModule, validateScenario } from "../src/schema/validate";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";

const TAGS = ["BEL", "BRA", "CHN", "DEU", "FRA", "GBR", "ITA", "MEX", "POL", "PRT", "RUS", "USA"];

describe("m7 twelve country world", () => {
  it("validates 12 country modules, 2 bonus modules, and world-2025", () => {
    const starters = world2025Modules.filter((mod) => mod.id.endsWith("-2025"));
    const bonuses = world2025Modules.filter((mod) => mod.stackable);
    expect(starters).toHaveLength(12);
    expect(bonuses).toHaveLength(2);
    expect(world2025Scenario.countrySlots.map((slot) => slot.tag).sort()).toEqual(TAGS);
    const known = world2025Modules.map((mod) => mod.id);
    for (const mod of world2025Modules) {
      expect(validateCountryModule(mod, { knownModuleIds: known }).errors, mod.id).toEqual([]);
    }
    expect(validateScenario(world2025Scenario, { knownModuleIds: known }).errors).toEqual([]);
    const focuses = starters.reduce((sum, mod) => sum + mod.focuses.length, 0);
    expect(focuses).toBe(180);
    for (const id of ["mex-2025", "gbr-2025", "bra-2025"]) {
      const mod = world2025Modules.find((item) => item.id === id)!;
      expect(mod.focuses).toHaveLength(15);
      expect(mod.decisions).toHaveLength(4);
      expect(mod.events).toHaveLength(4);
    }
  });

  it("has no overlapping focus coordinates in the 12 countries", () => {
    for (const mod of world2025Modules.filter((item) => item.id.endsWith("-2025"))) {
      const seen = new Set<string>();
      for (const focus of mod.focuses) {
        const key = focus.x + "," + focus.y;
        expect(seen.has(key), mod.id + " overlap " + key).toBe(false);
        seen.add(key);
      }
    }
  });

  it("runs 5 observer seeds for 240 ticks across 12 countries with distinct timelines", () => {
    const signatures = new Set<string>();
    for (const seed of [11, 29, 47, 83, 101]) {
      const engine = new SimulationEngine({
        seed,
        playerTag: null,
        autoPause: false,
        modules: world2025Modules,
        scenario: world2025Scenario,
      });
      engine.step(240);
      const state = engine.snapshot();
      expect(state.tick).toBe(240);
      expect(Object.keys(state.countries).sort()).toEqual(TAGS);
      const signature = Object.values(state.countries)
        .map((country) => country.tag + ":" + country.ideology + ":" + (country.factionId ?? "-") + ":" + country.completedFocuses.join("+"))
        .sort()
        .join("|") + "#" + state.chronicle.length + "#" + state.globalFlags.slice().sort().join(",");
      signatures.add(signature);
    }
    expect(signatures.size).toBe(5);
  });
});
