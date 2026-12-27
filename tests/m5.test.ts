import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { validateCountryModule, validateScenario } from "../src/schema/validate";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";
import { compileClausewitzImport } from "../src/parser/browserImport";
import { IDEOLOGY_COLORS } from "../src/ui/ideologies";

const focusText = readFileSync(new URL("./fixtures/sample_hoi4_focus.txt", import.meta.url), "utf8");
const locText = readFileSync(new URL("./fixtures/sample_l_english.yml", import.meta.url), "utf8");

describe("m5 nine countries and clausewitz import", () => {
  it("validates 9 country modules, 2 bonus modules, and world-2025", () => {
    const starters = world2025Modules.filter((mod) => mod.id.endsWith("-2025"));
    const bonuses = world2025Modules.filter((mod) => mod.stackable);
    expect(starters).toHaveLength(12);
    expect(bonuses).toHaveLength(2);
    expect(world2025Scenario.countrySlots.map((slot) => slot.tag).sort()).toEqual(["BEL", "BRA", "CHN", "DEU", "FRA", "GBR", "ITA", "MEX", "POL", "PRT", "RUS", "USA"]);
    const known = world2025Modules.map((mod) => mod.id);
    for (const mod of world2025Modules) {
      expect(validateCountryModule(mod, { knownModuleIds: known }).errors, mod.id).toEqual([]);
    }
    expect(validateScenario(world2025Scenario, { knownModuleIds: known }).errors).toEqual([]);
    for (const id of ["pol-2025", "ita-2025", "bel-2025"]) {
      const mod = world2025Modules.find((item) => item.id === id)!;
      expect(mod.focuses).toHaveLength(15);
      expect(mod.decisions).toHaveLength(4);
      expect(mod.events).toHaveLength(4);
    }
  });

  it("has no overlapping focus coordinates in the 9 modules", () => {
    for (const mod of world2025Modules.filter((item) => item.id.endsWith("-2025"))) {
      const seen = new Set<string>();
      for (const focus of mod.focuses) {
        const key = focus.x + "," + focus.y;
        expect(seen.has(key), mod.id + " overlap " + key).toBe(false);
        seen.add(key);
      }
    }
  });

  it("gives every used ideology a crisp color", () => {
    const used = new Set<string>();
    for (const mod of world2025Modules) {
      used.add(mod.startingIdeology);
      for (const focus of mod.focuses) {
        for (const effect of focus.effects) {
          if ("setIdeology" in effect) used.add(effect.setIdeology);
        }
      }
    }
    for (const ideology of used) {
      expect(IDEOLOGY_COLORS[ideology], ideology).toBeTruthy();
    }
  });

  it("runs 5 observer seeds for 240 ticks across 9 countries without crashes and with distinct timelines", () => {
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
      expect(Object.keys(state.countries).sort()).toEqual(["BEL", "BRA", "CHN", "DEU", "FRA", "GBR", "ITA", "MEX", "POL", "PRT", "RUS", "USA"]);
      const ideologies = Object.values(state.countries)
        .map((country) => country.tag + ":" + country.ideology + ":" + (country.factionId ?? "-") + ":" + country.completedFocuses.join("+"))
        .sort()
        .join("|");
      signatures.add(ideologies + "#" + state.chronicle.length + "#" + state.globalFlags.slice().sort().join(","));
    }
    expect(signatures.size).toBe(5);
  });

  it("compiles the sample HOI4 script into a valid country module", () => {
    const preview = compileClausewitzImport({
      focusSource: focusText,
      localizationSource: locText,
      targetTag: "POL",
      moduleId: "hoi4-sample",
      moduleName: "Sample HOI4 Tree",
    });
    expect(preview.errors).toEqual([]);
    expect(preview.validationErrors).toEqual([]);
    expect(preview.ok).toBe(true);
    expect(preview.focusCount).toBeGreaterThan(0);
    expect(preview.module?.tag).toBe("POL");
    expect(preview.module?.id).toBe("hoi4-sample");
    expect(validateCountryModule(preview.module).errors).toEqual([]);
  });
});
