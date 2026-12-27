import { useMemo, useState } from "react";
import type { CountryModule, ScenarioDefinition, ValidationIssue } from "../schema/types";
import { compileClausewitzImport, type ClausewitzImportPreview } from "../parser/browserImport";
import sampleFocus from "../../tests/fixtures/sample_hoi4_focus.txt?raw";
import sampleLoc from "../../tests/fixtures/sample_l_english.yml?raw";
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
  onInspectCountry?: (tag: string) => void;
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
  const [tab, setTab] = useState<"setup" | "clausewitz">("setup");
  const [cwTag, setCwTag] = useState("USA");
  const [cwCustomTag, setCwCustomTag] = useState("");
  const [cwModuleId, setCwModuleId] = useState("hoi4-import");
  const [cwModuleName, setCwModuleName] = useState("Imported HOI4 Tree");
  const [cwFocus, setCwFocus] = useState("");
  const [cwLoc, setCwLoc] = useState("");
  const [cwPreview, setCwPreview] = useState<ClausewitzImportPreview | null>(null);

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


  function chosenTag() {
    return (cwTag === "custom" ? cwCustomTag : cwTag).trim().toUpperCase();
  }

  function parsePreview() {
    const preview = compileClausewitzImport({
      focusSource: cwFocus,
      localizationSource: cwLoc,
      targetTag: chosenTag(),
      moduleId: cwModuleId,
      moduleName: cwModuleName,
    });
    setCwPreview(preview);
    return preview;
  }

  function loadClausewitz() {
    const preview = parsePreview();
    if (!preview.ok || !preview.module) return;
    const mod = preview.module;
    const nextRegistry = registry.filter((item) => item.id !== mod.id).concat([mod]);
    const tag = chosenTag();
    const known = assignments.some((item) => item.tag === tag);
    const nextAssignments = known ? swapBaseModule(assignments, tag, mod.id) : assignments;
    const nextScenario = applyAssignments(draftScenario, nextAssignments);
    commitRegistry(nextRegistry);
    setAssignments(nextAssignments);
    setDraftScenario(nextScenario);
    if (known) {
      props.onApply(nextScenario, nextRegistry);
      props.onInspectCountry?.(tag);
      setNotice("Loaded " + mod.id + " onto " + tag + ".");
    } else {
      setNotice("Registered " + mod.id + ". Assign it in the swapper.");
    }
  }

  function readTextFile(file: File | undefined, setter: (value: string) => void) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setter(String(reader.result ?? ""));
    reader.readAsText(file);
  }

  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal setup-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Modules / Setup">
        <div className="row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Modules / Setup</h2>
          <button onClick={props.onClose}>Close</button>
        </div>
        <p className="muted">Swap a base module, stack bonus modules, randomize the world, or import and export JSON.</p>
        <div className="tabs">
          <button className={tab === "setup" ? "active" : ""} onClick={() => setTab("setup")}>Swapper / Stacker and JSON</button>
          <button className={tab === "clausewitz" ? "active" : ""} onClick={() => setTab("clausewitz")}>HOI4 Clausewitz Import</button>
        </div>
        {tab === "setup" && (<>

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

        </>)}
        {tab === "clausewitz" && (
          <div className="clausewitz-import">
            <div className="setup-row">
              <label>
                Target Country Tag
                <select aria-label="Target Country Tag" value={cwTag} onChange={(e) => setCwTag(e.target.value)}>
                  {draftScenario.countrySlots.map((slot) => (
                    <option key={slot.tag} value={slot.tag}>{slot.tag}</option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
              </label>
              {cwTag === "custom" && (
                <label>
                  Custom tag
                  <input aria-label="Custom tag" value={cwCustomTag} onChange={(e) => setCwCustomTag(e.target.value)} maxLength={3} />
                </label>
              )}
              <label>
                Module ID
                <input aria-label="Module ID" value={cwModuleId} onChange={(e) => setCwModuleId(e.target.value)} />
              </label>
              <label>
                Module Name
                <input aria-label="Module Name" value={cwModuleName} onChange={(e) => setCwModuleName(e.target.value)} />
              </label>
            </div>
            <label>
              HOI4 focus tree script
              <textarea aria-label="HOI4 focus tree script" value={cwFocus} onChange={(e) => setCwFocus(e.target.value)} />
            </label>
            <label className="group">
              Focus script file
              <input type="file" accept=".txt,text/plain" onChange={(e) => readTextFile(e.target.files?.[0], setCwFocus)} />
            </label>
            <label>
              Optional l_english localization
              <textarea aria-label="HOI4 localization" value={cwLoc} onChange={(e) => setCwLoc(e.target.value)} />
            </label>
            <label className="group">
              Localization file
              <input type="file" accept=".yml,text/plain" onChange={(e) => readTextFile(e.target.files?.[0], setCwLoc)} />
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
              <button onClick={() => { setCwFocus(sampleFocus); setCwLoc(sampleLoc); setCwPreview(null); }}>Load Sample HOI4 Script</button>
              <button onClick={() => parsePreview()}>Parse & Preview</button>
              <button className="primary" onClick={loadClausewitz}>Load into Game</button>
            </div>
            {cwPreview && (
              <div className="cw-preview">
                <div>Extracted focuses: {cwPreview.focusCount}</div>
                <div>Prerequisite links: {cwPreview.prerequisiteLinkCount}</div>
                <div>Mutually exclusive links: {cwPreview.mutuallyExclusiveCount}</div>
                <div>Grid bounds: {cwPreview.bounds ? "x " + cwPreview.bounds.minX + " to " + cwPreview.bounds.maxX + ", y " + cwPreview.bounds.minY + " to " + cwPreview.bounds.maxY : "none"}</div>
                <div>Schema validation: {cwPreview.validationErrors.length === 0 && cwPreview.errors.length === 0 ? "passed with 0 errors" : "failed"}</div>
                {cwPreview.module && (
                  <ul>
                    {cwPreview.module.focuses.map((focus) => (
                      <li key={focus.id}>{focus.icon ?? ""} {focus.name} ({focus.x}, {focus.y})</li>
                    ))}
                  </ul>
                )}
                {cwPreview.warnings.length > 0 && (
                  <ul className="muted">{cwPreview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
                )}
                {(cwPreview.errors.length > 0 || cwPreview.validationErrors.length > 0) && (
                  <ul className="error-list">
                    {cwPreview.errors.map((error) => <li key={error}>{error}</li>)}
                    {cwPreview.validationErrors.map((error, i) => <li key={i}>{error.path}: {error.message}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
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
