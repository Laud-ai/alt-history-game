import { describe, expect, it } from "vitest";
import { validateCountryModule, validateScenario } from "../src/schema/validate";
import { focus, moduleOf, scenarioOf } from "./fixtures";

describe("schema validation", () => {
  it("accepts a valid country module", () => {
    const mod = moduleOf({
      id: "usa",
      tag: "USA",
      focuses: [
        focus({ id: "a", name: "A" }),
        focus({ id: "b", name: "B", prereqs: [["a"]] }),
      ],
      decisions: [{
        id: "d1",
        category: "politics",
        name: "Act",
        description: "Do a thing",
        effects: [{ setFlag: "acted" }],
        aiWeight: { base: 1 },
      }],
      events: [{
        id: "e1",
        title: "News",
        description: "Something happened",
        scope: "country",
        options: [{ id: "ok", label: "OK", effects: [], aiChance: 1 }],
      }],
      chainNext: [{ moduleId: "usa_next", weight: 2 }],
      stackable: true,
    });
    const result = validateCountryModule(mod);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("catches missing fields", () => {
    const result = validateCountryModule({ id: "x" });
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.path === "$.tag")).toBe(true);
    expect(result.errors.some((e) => e.path === "$.focuses")).toBe(true);
  });

  it("catches broken prerequisite references", () => {
    const mod = moduleOf({
      id: "usa",
      tag: "USA",
      focuses: [focus({ id: "a", name: "A", prereqs: [["missing"]] })],
    });
    const result = validateCountryModule(mod);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.message.includes("unknown prerequisite"))).toBe(true);
  });

  it("catches unknown mutually exclusive references and bad effects", () => {
    const mod = moduleOf({
      id: "usa",
      tag: "USA",
      focuses: [focus({
        id: "a",
        name: "A",
        mutuallyExclusive: ["ghost"],
        effects: [{ completeFocus: "nope" }],
      })],
    });
    const result = validateCountryModule(mod);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.message.includes("mutually exclusive"))).toBe(true);
    expect(result.errors.some((e) => e.message.includes("unknown focus"))).toBe(true);
  });

  it("accepts a valid scenario and rejects unknown owners", () => {
    const scenario = scenarioOf(["USA", "POR"]);
    expect(validateScenario(scenario).ok).toBe(true);
    scenario.regions[0]!.initialOwnerTag = "ZZZ";
    const bad = validateScenario(scenario);
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.message.includes("unknown owner"))).toBe(true);
  });

  it("rejects a bad start date and tick unit", () => {
    const scenario = scenarioOf(["USA"]) as unknown as Record<string, unknown>;
    scenario.startDate = "01-01-2025";
    scenario.tickUnit = "month";
    const bad = validateScenario(scenario);
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.path === "$.startDate")).toBe(true);
    expect(bad.errors.some((e) => e.path === "$.tickUnit")).toBe(true);
  });
});
