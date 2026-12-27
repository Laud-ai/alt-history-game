import type { CountryModule, ScenarioDefinition } from "../schema/types";
import { validateCountryModule, validateScenario } from "../schema/validate";
import type { ValidationIssue } from "../schema/types";
import { Mulberry32 } from "../engine/rng";

export interface ModuleAssignment {
  tag: string;
  moduleIds: string[];
}

export interface RandomizeOptions {
  shuffleModules: boolean;
  randomizeIdeologyLeaders: boolean;
}

export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function assignmentsFromScenario(scenario: ScenarioDefinition): ModuleAssignment[] {
  return scenario.countrySlots.map((slot) => ({ tag: slot.tag, moduleIds: [...slot.moduleIds] }));
}

export function applyAssignments(scenario: ScenarioDefinition, assignments: ModuleAssignment[]): ScenarioDefinition {
  const next = cloneJson(scenario);
  const byTag = new Map(assignments.map((a) => [a.tag, a.moduleIds]));
  for (const slot of next.countrySlots) {
    const ids = byTag.get(slot.tag);
    if (ids && ids.length > 0) slot.moduleIds = [...ids];
  }
  return next;
}

export function swapBaseModule(assignments: ModuleAssignment[], tag: string, moduleId: string): ModuleAssignment[] {
  return assignments.map((a) => {
    if (a.tag !== tag) return { tag: a.tag, moduleIds: [...a.moduleIds] };
    const rest = a.moduleIds.slice(1).filter((id) => id !== moduleId);
    return { tag, moduleIds: [moduleId, ...rest] };
  });
}

export function stackModuleOn(assignments: ModuleAssignment[], tag: string, moduleId: string): ModuleAssignment[] {
  return assignments.map((a) => {
    if (a.tag !== tag) return { tag: a.tag, moduleIds: [...a.moduleIds] };
    if (a.moduleIds.includes(moduleId)) return { tag: a.tag, moduleIds: [...a.moduleIds] };
    return { tag, moduleIds: [...a.moduleIds, moduleId] };
  });
}

export function unstackModuleOn(assignments: ModuleAssignment[], tag: string, moduleId: string): ModuleAssignment[] {
  return assignments.map((a) => {
    if (a.tag !== tag) return { tag: a.tag, moduleIds: [...a.moduleIds] };
    if (a.moduleIds[0] === moduleId) return { tag: a.tag, moduleIds: [...a.moduleIds] };
    return { tag, moduleIds: a.moduleIds.filter((id) => id !== moduleId) };
  });
}

function shuffle<T>(items: T[], rng: Mulberry32): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

export function randomizeWorld(
  scenario: ScenarioDefinition,
  modules: CountryModule[],
  seed: number,
  options: RandomizeOptions,
): { scenario: ScenarioDefinition; modules: CountryModule[] } {
  const rng = new Mulberry32(seed);
  let nextModules = cloneJson(modules);
  let assignments = assignmentsFromScenario(scenario);

  if (options.shuffleModules) {
    const bases = assignments.map((a) => a.moduleIds[0]!).filter(Boolean);
    const shuffled = shuffle(bases, rng);
    assignments = assignments.map((a, i) => ({
      tag: a.tag,
      moduleIds: [shuffled[i] ?? a.moduleIds[0]!, ...a.moduleIds.slice(1)],
    }));
  }

  if (options.randomizeIdeologyLeaders) {
    const ideologies = [...new Set(nextModules.map((m) => m.startingIdeology))];
    const leaders = [...new Set(nextModules.map((m) => m.startingLeader))];
    const replacements = new Map<string, CountryModule>();
    for (const assignment of assignments) {
      const baseId = assignment.moduleIds[0];
      const base = nextModules.find((m) => m.id === baseId);
      if (!base) continue;
      const copy = cloneJson(base);
      copy.id = base.id + "__" + assignment.tag + "_rand";
      if (ideologies.length) copy.startingIdeology = ideologies[rng.int(ideologies.length)]!;
      if (leaders.length) copy.startingLeader = leaders[rng.int(leaders.length)]!;
      replacements.set(assignment.tag, copy);
      nextModules.push(copy);
    }
    assignments = assignments.map((a) => {
      const copy = replacements.get(a.tag);
      if (!copy) return a;
      return { tag: a.tag, moduleIds: [copy.id, ...a.moduleIds.slice(1)] };
    });
  }

  return { scenario: applyAssignments(scenario, assignments), modules: nextModules };
}

export function parseImportedJson(text: string): { ok: true; value: unknown } | { ok: false; errors: ValidationIssue[] } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (err) {
    return { ok: false, errors: [{ path: "$", message: err instanceof Error ? err.message : "Invalid JSON" }] };
  }
}

export function importCountryModule(text: string, knownModuleIds?: string[]): { ok: true; module: CountryModule } | { ok: false; errors: ValidationIssue[] } {
  const parsed = parseImportedJson(text);
  if (!parsed.ok) return parsed;
  const result = validateCountryModule(parsed.value, knownModuleIds ? { knownModuleIds } : {});
  if (!result.ok) return { ok: false, errors: result.errors };
  return { ok: true, module: parsed.value as CountryModule };
}

export function importScenario(text: string, knownModuleIds?: string[]): { ok: true; scenario: ScenarioDefinition } | { ok: false; errors: ValidationIssue[] } {
  const parsed = parseImportedJson(text);
  if (!parsed.ok) return parsed;
  const result = validateScenario(parsed.value, knownModuleIds ? { knownModuleIds } : {});
  if (!result.ok) return { ok: false, errors: result.errors };
  return { ok: true, scenario: parsed.value as ScenarioDefinition };
}

export function exportJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}
