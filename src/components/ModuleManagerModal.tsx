import { useMemo, useState } from "react";
import type { CountryModule, ScenarioDefinition, ValidationIssue } from "../schema/types";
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
  type ModuleAssignment,
} from "../setup/worldSetup";

interface Props {
  modules: CountryModule[];
  scenario: ScenarioDefinition;
  seed: number;
  onClose: () => void;
  onRegistryChange: (modules: CountryModule[]) => void;
  onApply: (scenario: ScenarioDefinition, modules: CountryModule[]) => void;
}

function downloadJson(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ModuleManagerModal(props: Props) {
  const [draftScenario, setDraftScenario] = useState<ScenarioDefinition>(props.scenario);
  const [assignments, setAssignments] = useState<ModuleAssignment[]>(() => assignmentsFromScenario(props.scenario));
  const [registry, setRegistry] = useState<CountryModule[]>(props.modules);
  const [shuffleModules, setShuffleModules] = useState(true);
  const [randomizeIdeologyLeaders, setRandomizeIdeologyLeaders] = useState(true);
  const [exportModuleId, setExportModuleId] = useState(props.modules[0]?.id ?? "");
  const [paste, setPaste] = useState("");
  const [errors, setErrors] = useState<ValidationIssue[]>([]);
  const [notice, setNotice] = useState("");

  const stackable = useMemo(() => registry.filter((m) => m.stackable), [registry]);

  function commitRegistry(next: CountryModule[]) {
    setRegistry(next);
    props.onRegistryChange(next);
  }

  function applyNow(nextScenario: ScenarioDefinition, nextModules: CountryModule[], nextAssignments: ModuleAssignment[]) {
    const built = applyAssignments(nextScenario, nextAssignments);
    props.onApply(built, nextModules);
  }

  function handleRandomize() {
    const base = applyAssignments(draftScenario, assignments);
    const result = randomizeWorld(base, registry, props.seed, {
      shuffleModules,
      randomizeIdeologyLeaders,
    });
    setDraftScenario(result.scenario);
    setAssignments(assignmentsFromScenario(result.scenario));
    commitRegistry(result.modules);
    props.onApply(result.scenario, result.modules);
    setNotice("Randomized world applied.");
    setErrors([]);
  }

  function readFile(file: File | undefined, kind: "module" | "scenario") {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => importText(String(reader.result ?? ""), kind);
    reader.readAsText(file);
  }

  function importText(text: string, kind: "module" | "scenario") {
    const known = registry.map((m) => m.id);
    if (kind === "module") {
      const result = importCountryModule(text);
      if (!result.ok) {
        setErrors(result.errors);
        setNotice("");
        return;
      }
      const next = registry.filter((m) => m.id !== result.module.id).concat([result.module]);
      commitRegistry(next);
      setExportModuleId(result.module.id);
      setErrors([]);
      setNotice("Imported module " + result.module.id + ".");
      return;
    }
    const result = importScenario(text, known);
    if (!result.ok) {
      setErrors(result.errors);
      setNotice("");
      return;
    }
    setDraftScenario(result.scenario);
    setAssignments(assignmentsFromScenario(result.scenario));
    setErrors([]);
    setNotice("Imported scenario " + result.scenario.id + ". Apply to restart.");
  }

  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal setup-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Modules / Setup">
        <div className="row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Modules / Setup</h2>
          <button onClick={props.onClose}>Close</button>
        </div>
        <p className="muted">Swap a base module, stack bonus modules, randomize the world, or import and export JSON.</p>

        {assignments.map((assignment) => {
          const baseId = assignment.moduleIds[0] ?? "";
          const stacked = assignment.moduleIds.slice(1);
          return (
            <div className="setup-row" key={assignment.tag}>
              <strong>{assignment.tag}</strong>
              <label>
                Base module
                <select
                  aria-label={"Base module " + assignment.tag}
                  value={baseId}
                  onChange={(e) => setAssignments(swapBaseModule(assignments, assignment.tag, e.target.value))}
                >
                  {registry.map((mod) => (
                    <option key={mod.id} value={mod.id}>{mod.id}</option>
                  ))}
                </select>
              </label>
              <div>
                <div className="muted">Stacked: {stacked.length ? stacked.join(", ") : "none"}</div>
                <div className="group" style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                  {stacked.map((id) => (
                    <button key={id} onClick={() => setAssignments(unstackModuleOn(assignments, assignment.tag, id))}>
                      Unstack {id}
                    </button>
                  ))}
                </div>
                <select
                  aria-label={"Stack module " + assignment.tag}
                  defaultValue=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setAssignments(stackModuleOn(assignments, assignment.tag, e.target.value));
                    e.target.value = "";
                  }}
                >
                  <option value="">Stack bonus module</option>
                  {stackable.filter((mod) => !assignment.moduleIds.includes(mod.id)).map((mod) => (
                    <option key={mod.id} value={mod.id}>{mod.id}</option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}

        <div className="group" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, alignItems: "center" }}>
          <label className="group">
            <input type="checkbox" checked={shuffleModules} onChange={(e) => setShuffleModules(e.target.checked)} />
            Shuffle country modules
          </label>
          <label className="group">
            <input type="checkbox" checked={randomizeIdeologyLeaders} onChange={(e) => setRandomizeIdeologyLeaders(e.target.checked)} />
            Randomize starting ideologies/leaders
          </label>
          <button onClick={handleRandomize}>Randomize World</button>
          <button className="primary" onClick={() => applyNow(draftScenario, registry, assignments)}>Apply & Restart Simulation</button>
        </div>

        <div className="group" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, alignItems: "center" }}>
          <button onClick={() => downloadJson(draftScenario.id + ".json", exportJson(applyAssignments(draftScenario, assignments)))}>
            Export Active Scenario JSON
          </button>
          <select aria-label="Export module" value={exportModuleId} onChange={(e) => setExportModuleId(e.target.value)}>
            {registry.map((mod) => (
              <option key={mod.id} value={mod.id}>{mod.id}</option>
            ))}
          </select>
          <button onClick={() => {
            const mod = registry.find((m) => m.id === exportModuleId);
            if (mod) downloadJson(mod.id + ".json", exportJson(mod));
          }}>
            Export Country Module JSON
          </button>
        </div>

        <div style={{ marginTop: 12 }}>
          <textarea
            aria-label="Paste JSON"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder="Paste country module or scenario JSON"
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            <button onClick={() => importText(paste, "module")}>Import Country Module JSON</button>
            <button onClick={() => importText(paste, "scenario")}>Import Scenario JSON</button>
            <label className="group">
              Module file
              <input type="file" accept="application/json,.json" onChange={(e) => readFile(e.target.files?.[0], "module")} />
            </label>
            <label className="group">
              Scenario file
              <input type="file" accept="application/json,.json" onChange={(e) => readFile(e.target.files?.[0], "scenario")} />
            </label>
          </div>
        </div>

        {notice && <p className="muted">{notice}</p>}
        {errors.length > 0 && (
          <ul className="error-list">
            {errors.map((err, i) => (
              <li key={i}>{err.path}: {err.message}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
