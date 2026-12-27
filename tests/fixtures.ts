import type { CountryModule, FocusNode, ScenarioDefinition } from "../src/schema/types";

export function focus(partial: Partial<FocusNode> & Pick<FocusNode, "id" | "name">): FocusNode {
  return {
    description: partial.description ?? partial.name,
    durationTicks: partial.durationTicks ?? 1,
    x: partial.x ?? 0,
    y: partial.y ?? 0,
    prereqs: partial.prereqs ?? [],
    effects: partial.effects ?? [],
    aiWeight: partial.aiWeight ?? { base: 1 },
    ...partial,
  };
}

export function moduleOf(partial: Partial<CountryModule> & Pick<CountryModule, "id" | "tag">): CountryModule {
  return {
    name: partial.name ?? partial.tag,
    era: "2025",
    sourceMod: "test",
    compatibleTags: [partial.tag],
    tags: [],
    color: "#224466",
    startingIdeology: "neutral",
    startingLeader: "Leader",
    startingFlags: [],
    startingVars: {},
    focuses: [],
    decisions: [],
    events: [],
    ...partial,
  };
}

export function scenarioOf(tags: string[], moduleIds?: Record<string, string[]>): ScenarioDefinition {
  return {
    id: "test",
    name: "Test",
    description: "Test scenario",
    startDate: "2025-01-01",
    tickUnit: "day",
    globalFlags: [],
    regions: tags.map((tag) => ({ id: tag + "_home", name: tag, initialOwnerTag: tag, coreTags: [tag] })),
    factions: [],
    wars: [],
    countrySlots: tags.map((tag) => ({ tag, moduleIds: moduleIds?.[tag] ?? [tag.toLowerCase()] })),
  };
}
