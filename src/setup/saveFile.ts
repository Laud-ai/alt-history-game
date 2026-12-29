import type { CountryModule, ScenarioDefinition } from "../schema/types";
import { validateCountryModule, validateScenario } from "../schema/validate";
import type { SaveFile } from "../engine/engine";
import type { EncodedSnapshot } from "../engine/historyCodec";
import type { WorldState } from "../engine/state";

export interface RunSave {
  kind: "alt-history-save";
  version: 1;
  scenario: ScenarioDefinition;
  modules: CountryModule[];
  state: WorldState;
  history: EncodedSnapshot[];
}

export function buildRunSave(
  scenario: ScenarioDefinition,
  modules: CountryModule[],
  save: SaveFile,
): RunSave {
  return {
    kind: "alt-history-save",
    version: 1,
    scenario,
    modules,
    state: save.state,
    history: save.history,
  };
}

export function parseRunSave(text: string): { ok: true; save: RunSave } | { ok: false; error: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Invalid JSON" };
  }
  if (!value || typeof value !== "object") return { ok: false, error: "Save file must be an object" };
  const save = value as Partial<RunSave>;
  if (save.kind !== "alt-history-save") return { ok: false, error: "Not an alt-history save" };
  if (!save.scenario || !Array.isArray(save.modules) || !save.state) return { ok: false, error: "Save file is missing scenario, modules, or state" };
  const known = save.modules.map((mod) => mod.id);
  for (const mod of save.modules) {
    const result = validateCountryModule(mod, { knownModuleIds: known });
    if (!result.ok) return { ok: false, error: result.errors[0]?.path + ": " + result.errors[0]?.message };
  }
  const scenario = validateScenario(save.scenario, { knownModuleIds: known });
  if (!scenario.ok) return { ok: false, error: scenario.errors[0]?.path + ": " + scenario.errors[0]?.message };
  const state = save.state as WorldState;
  if (typeof state.tick !== "number" || typeof state.rngState !== "number" || !state.countries) {
    return { ok: false, error: "Save state is incomplete" };
  }
  return { ok: true, save: { ...save, history: Array.isArray(save.history) ? save.history : [] } as RunSave };
}
