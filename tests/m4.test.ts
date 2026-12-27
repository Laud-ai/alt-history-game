import { describe, expect, it } from "vitest";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";
import {
  applyAssignments,
  assignmentsFromScenario,
  exportJson,
  importCountryModule,
  importScenario,
  randomizeWorld,
  stackModuleOn,
  swapBaseModule,
  unstackModuleOn,
} from "../src/setup/worldSetup";
import { SimulationEngine } from "../src/engine/engine";
import { validateCountryModule, validateScenario } from "../src/schema/validate";

describe("m4 module setup", () => {
  it("swaps a base module across countries and stacks bonus modules", () => {
    let assignments = assignmentsFromScenario(world2025Scenario);
    assignments = swapBaseModule(assignments, "PRT", "usa-2025");
    assignments = stackModuleOn(assignments, "PRT", "usa-fracture-crisis");
    const prt = assignments.find((a) => a.tag === "PRT")!;
    expect(prt.moduleIds).toEqual(["usa-2025", "usa-fracture-crisis"]);
    assignments = unstackModuleOn(assignments, "PRT", "usa-fracture-crisis");
    expect(assignments.find((a) => a.tag === "PRT")!.moduleIds).toEqual(["usa-2025"]);

    const scenario = applyAssignments(world2025Scenario, assignments);
    const engine = new SimulationEngine({ seed: 7, modules: world2025Modules, scenario, playerTag: null });
    expect(engine.snapshot().countries.PRT!.moduleIds[0]).toBe("usa-2025");
    expect(engine.focusesOf("PRT").length).toBe(world2025Modules.find((m) => m.id === "usa-2025")!.focuses.length);
  });

  it("randomizes the world deterministically from a seed", () => {
    const a = randomizeWorld(world2025Scenario, world2025Modules, 42, { shuffleModules: true, randomizeIdeologyLeaders: true });
    const b = randomizeWorld(world2025Scenario, world2025Modules, 42, { shuffleModules: true, randomizeIdeologyLeaders: true });
    expect(a.scenario).toEqual(b.scenario);
    expect(a.modules.map((m) => m.id)).toEqual(b.modules.map((m) => m.id));
    const bases = a.scenario.countrySlots.map((s) => s.moduleIds[0]);
    expect(new Set(bases).size).toBe(bases.length);
    for (const mod of a.modules) {
      expect(validateCountryModule(mod).errors).toEqual([]);
    }
    const known = a.modules.map((m) => m.id);
    expect(validateScenario(a.scenario, { knownModuleIds: known }).errors).toEqual([]);
  });

  it("round-trips scenario and module JSON through export and import", () => {
    const scenarioText = exportJson(world2025Scenario);
    const importedScenario = importScenario(scenarioText, world2025Modules.map((m) => m.id));
    expect(importedScenario.ok).toBe(true);
    if (importedScenario.ok) expect(importedScenario.scenario).toEqual(world2025Scenario);

    const moduleText = exportJson(world2025Modules[0]);
    const importedModule = importCountryModule(moduleText);
    expect(importedModule.ok).toBe(true);
    if (importedModule.ok) expect(importedModule.module).toEqual(world2025Modules[0]);

    const bad = importCountryModule("{ not json");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors[0]!.path).toBe("$");

    const invalid = importCountryModule(JSON.stringify({ id: "x" }));
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errors.length).toBeGreaterThan(0);
  });
});

