import type { CountryModule, Decision, FocusNode, NarrativeEvent, ScenarioDefinition } from "../schema/types";

export interface SyntheticWorld {
  modules: CountryModule[];
  scenario: ScenarioDefinition;
}

function focus(tag: string, i: number): FocusNode {
  const id = tag + "_f" + i;
  const prereqs = i === 0 ? [] : i % 5 === 0 ? [[tag + "_f" + (i - 1), tag + "_f" + (i - 2)]] : [[tag + "_f" + (i - 1)]];
  return {
    id,
    name: "Focus " + i,
    description: "Synthetic focus " + i,
    durationTicks: 2 + (i % 4),
    x: i,
    y: i % 3,
    prereqs,
    mutuallyExclusive: i === 7 ? [tag + "_f6"] : undefined,
    effects: [
      { addVar: { var: "progress", value: 1 } },
      ...(i === 4 ? [{ setFlag: "midway" } as const] : []),
    ],
    aiWeight: { base: 1 + (i % 3) },
  };
}

function decision(tag: string, i: number): Decision {
  return {
    id: tag + "_d" + i,
    category: "synthetic",
    name: "Decision " + i,
    description: "Synthetic decision",
    cooldownTicks: 6,
    durationTicks: i === 0 ? 3 : undefined,
    costVar: "political",
    cost: 1,
    effects: [{ addVar: { var: "political", value: 2 } }],
    removeEffects: i === 0 ? [{ addVar: { var: "progress", value: 1 } }] : undefined,
    aiWeight: { base: 1 },
  };
}

function event(tag: string, i: number): NarrativeEvent {
  return {
    id: tag + "_e" + i,
    title: "Event " + i,
    description: "Synthetic event",
    scope: i === 4 ? "global" : "country",
    isTriggeredOnly: i === 1,
    fireOnce: i !== 2,
    trigger: i === 1 ? { hasFlag: "midway" } : undefined,
    mtthTicks: i === 1 ? undefined : 40 + i * 10,
    options: [
      { id: "a", label: "Accept", effects: [{ addVar: { var: "progress", value: 1 } }], aiChance: 2 },
      { id: "b", label: "Decline", effects: [{ setFlag: "declined" }], aiChance: 1 },
    ],
  };
}

export function buildSyntheticWorld(countryCount = 100): SyntheticWorld {
  const modules: CountryModule[] = [];
  const slots: ScenarioDefinition["countrySlots"] = [];
  const regions: ScenarioDefinition["regions"] = [];
  for (let c = 0; c < countryCount; c++) {
    const tag = "C" + String(c).padStart(3, "0");
    const focuses = Array.from({ length: 15 }, (_, i) => focus(tag, i));
    const decisions = Array.from({ length: 5 }, (_, i) => decision(tag, i));
    const events = Array.from({ length: 5 }, (_, i) => event(tag, i));
    modules.push({
      id: tag + "_mod",
      tag,
      name: "Country " + tag,
      era: "2025",
      sourceMod: "synthetic",
      compatibleTags: [tag],
      tags: ["synthetic"],
      color: "#336699",
      startingIdeology: "neutral",
      startingLeader: "Leader " + tag,
      startingFlags: [],
      startingVars: { progress: 0, political: 20 },
      focuses,
      decisions,
      events,
    });
    slots.push({ tag, moduleIds: [tag + "_mod"] });
    regions.push({ id: tag + "_home", name: tag + " homeland", initialOwnerTag: tag, coreTags: [tag] });
  }
  return {
    modules,
    scenario: {
      id: "synthetic-100",
      name: "Synthetic benchmark",
      description: "Generated workload for the narrative tick engine.",
      startDate: "2025-01-01",
      tickUnit: "day",
      globalFlags: [],
      regions,
      factions: [],
      wars: [],
      countrySlots: slots,
    },
  };
}
