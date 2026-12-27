import type { CountryModule } from "../schema/types";
import { validateCountryModule } from "../schema/validate";
import { extractCountryModule } from "./focusExtractor";
import { extractEvents, type RawEventClause } from "./eventExtractor";
import { extractDecisions, type RawDecisionClause } from "./decisionExtractor";
import { parseLocalization } from "./localization";

export interface DistillBundle {
  module: CountryModule;
  rawClauses: {
    focuses: Record<string, unknown>;
    events: Record<string, RawEventClause>;
    decisions: Record<string, RawDecisionClause>;
  };
  stats: {
    focuses: number;
    events: number;
    decisions: number;
    localizationKeys: number;
  };
  warnings: string[];
}

export interface CompileHoi4Input {
  tag: string;
  id: string;
  name: string;
  focusSources?: string[];
  eventSources?: string[];
  decisionSources?: string[];
  localizationSources?: string[];
}

export function compileHoi4Mod(input: CompileHoi4Input): DistillBundle {
  const warnings: string[] = [];
  const localization: Record<string, string> = {};
  for (const source of input.localizationSources ?? []) Object.assign(localization, parseLocalization(source));

  let module: CountryModule | undefined;
  const focusRaw: Record<string, unknown> = {};
  for (const source of input.focusSources ?? []) {
    const extracted = extractCountryModule(source, { localization, sourceMod: "hoi4", era: "imported" });
    if (!module) module = extracted.module;
    else {
      const seen = new Set(module.focuses.map((focus) => focus.id));
      for (const focus of extracted.module.focuses) {
        if (seen.has(focus.id)) {
          warnings.push("Duplicate focus id " + focus.id + " was skipped.");
          continue;
        }
        module.focuses.push(focus);
      }
    }
    Object.assign(focusRaw, extracted.rawClausewitz);
  }

  if (!module) {
    module = {
      id: input.id,
      tag: input.tag,
      name: input.name,
      era: "imported",
      sourceMod: "hoi4",
      compatibleTags: [input.tag],
      tags: ["clausewitz-skeleton"],
      color: "#6d7c8d",
      startingIdeology: "neutral",
      startingLeader: "unknown",
      startingFlags: [],
      startingVars: {},
      focuses: [],
      decisions: [],
      events: [],
    };
    warnings.push("No focus tree was provided.");
  }

  const eventRaw: Record<string, RawEventClause> = {};
  for (const source of input.eventSources ?? []) {
    const extracted = extractEvents(source, localization);
    warnings.push(...extracted.warnings);
    for (const event of extracted.events) {
      if (module.events.some((item) => item.id === event.id)) {
        warnings.push("Duplicate event id " + event.id + " was skipped.");
        continue;
      }
      module.events.push(event);
    }
    Object.assign(eventRaw, extracted.rawClauses);
  }

  const decisionRaw: Record<string, RawDecisionClause> = {};
  for (const source of input.decisionSources ?? []) {
    const extracted = extractDecisions(source, localization);
    warnings.push(...extracted.warnings);
    for (const decision of extracted.decisions) {
      if (module.decisions.some((item) => item.id === decision.id)) {
        warnings.push("Duplicate decision id " + decision.id + " was skipped.");
        continue;
      }
      module.decisions.push(decision);
    }
    Object.assign(decisionRaw, extracted.rawClauses);
  }

  module.id = input.id;
  module.tag = input.tag;
  module.name = input.name;
  module.compatibleTags = [input.tag];
  if (module.startingIdeology === "unknown") module.startingIdeology = "neutral";

  const validation = validateCountryModule(module);
  if (!validation.ok) {
    for (const error of validation.errors) warnings.push(error.path + ": " + error.message);
  }

  return {
    module,
    rawClauses: { focuses: focusRaw, events: eventRaw, decisions: decisionRaw },
    stats: {
      focuses: module.focuses.length,
      events: module.events.length,
      decisions: module.decisions.length,
      localizationKeys: Object.keys(localization).length,
    },
    warnings,
  };
}
