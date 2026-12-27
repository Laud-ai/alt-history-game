import type { CountryModule, ValidationIssue } from "../schema/types";
import { validateCountryModule } from "../schema/validate";
import { extractCountryModule } from "./focusExtractor";
import { parseLocalization } from "./localization";

export interface ClausewitzImportRequest {
  focusSource: string;
  localizationSource?: string;
  targetTag: string;
  moduleId: string;
  moduleName: string;
}

export interface ClausewitzImportPreview {
  ok: boolean;
  module?: CountryModule;
  focusCount: number;
  prerequisiteLinkCount: number;
  mutuallyExclusiveCount: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number } | null;
  validationErrors: ValidationIssue[];
  warnings: string[];
  errors: string[];
}

export function compileClausewitzImport(request: ClausewitzImportRequest): ClausewitzImportPreview {
  const warnings: string[] = [];
  const errors: string[] = [];
  const tag = request.targetTag.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(tag)) errors.push("Target country tag must be a 3-letter code.");
  if (!request.focusSource.trim()) errors.push("Paste or upload a HOI4 focus tree script.");
  if (!request.moduleId.trim()) errors.push("Module ID is required.");
  if (errors.length) {
    return { ok: false, focusCount: 0, prerequisiteLinkCount: 0, mutuallyExclusiveCount: 0, bounds: null, validationErrors: [], warnings, errors };
  }

  try {
    const localization = request.localizationSource?.trim() ? parseLocalization(request.localizationSource) : {};
    const extracted = extractCountryModule(request.focusSource, {
      localization,
      sourceMod: "clausewitz-import",
      era: "imported",
    });
    const module = extracted.module;
    module.id = request.moduleId.trim();
    module.name = request.moduleName.trim() || module.name;
    module.tag = tag;
    module.compatibleTags = [tag];
    if (module.startingIdeology === "unknown") module.startingIdeology = "neutral";

    if (extracted.tree.focuses.length === 0) errors.push("No focus blocks were found.");
    const missingNames = module.focuses.filter((focus) => focus.name === focus.id).length;
    if (request.localizationSource?.trim() && missingNames > 0) {
      warnings.push(missingNames + " focus titles had no localization and kept their ids.");
    }
    if (!request.localizationSource?.trim()) warnings.push("No localization file was provided. Focus titles use their ids.");

    const coords = new Set<string>();
    for (const focus of module.focuses) {
      const key = focus.x + "," + focus.y;
      if (coords.has(key)) warnings.push("Overlapping grid position at " + key + ".");
      coords.add(key);
    }

    const xs = module.focuses.map((focus) => focus.x);
    const ys = module.focuses.map((focus) => focus.y);
    const bounds = module.focuses.length
      ? { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
      : null;
    const prerequisiteLinkCount = module.focuses.reduce((sum, focus) => sum + focus.prereqs.reduce((inner, group) => inner + group.length, 0), 0);
    const mutuallyExclusiveCount = module.focuses.reduce((sum, focus) => sum + (focus.mutuallyExclusive?.length ?? 0), 0);
    const validation = validateCountryModule(module);
    return {
      ok: errors.length === 0 && validation.ok,
      module,
      focusCount: module.focuses.length,
      prerequisiteLinkCount,
      mutuallyExclusiveCount,
      bounds,
      validationErrors: validation.errors,
      warnings,
      errors,
    };
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "Could not parse the Clausewitz script.");
    return { ok: false, focusCount: 0, prerequisiteLinkCount: 0, mutuallyExclusiveCount: 0, bounds: null, validationErrors: [], warnings, errors };
  }
}
