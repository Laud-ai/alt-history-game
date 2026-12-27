import type { AiWeight, CountryModule, FocusNode, WeightModifier } from "../schema/types";
import { entriesNamed, firstValue, isBlock, scalarText, type ClausewitzBlock } from "./ast";
import { parseClausewitz } from "./parse";

export interface ClausewitzFocusIR {
  id: string;
  x: number;
  y: number;
  relativePositionId?: string;
  cost: number;
  prerequisites: string[][];
  mutuallyExclusive: string[];
  icon?: string;
  rawAvailable?: ClausewitzBlock;
  rawBypass?: ClausewitzBlock;
  rawCompletionReward?: ClausewitzBlock;
  aiWeight: AiWeight;
}

export interface ClausewitzFocusTreeIR {
  id: string;
  countryTag?: string;
  focuses: ClausewitzFocusIR[];
}

export interface ExtractOptions {
  ticksPerCost?: number;
  localization?: Record<string, string>;
  sourceMod?: string;
  era?: string;
}

export interface ExtractedModule {
  module: CountryModule;
  tree: ClausewitzFocusTreeIR;
  rawClausewitz: Record<string, { available?: ClausewitzBlock; bypass?: ClausewitzBlock; completionReward?: ClausewitzBlock }>;
}

function blockOf(value: unknown): ClausewitzBlock | undefined {
  if (value && typeof value === "object" && (value as ClausewitzBlock).kind === "block") return value as ClausewitzBlock;
  return undefined;
}

function numberOf(block: ClausewitzBlock, key: string, fallback: number): number {
  const text = scalarText(firstValue(block, key));
  if (text === undefined) return fallback;
  const n = Number(text);
  return Number.isFinite(n) ? n : fallback;
}

function focusIdsIn(block: ClausewitzBlock | undefined): string[] {
  if (!block) return [];
  const ids: string[] = [];
  for (const entry of block.entries) {
    if (entry.key === "focus") {
      const text = scalarText(entry.value);
      if (text) ids.push(text);
    }
  }
  return ids;
}

function parseAi(block: ClausewitzBlock | undefined): AiWeight {
  if (!block) return { base: 1 };
  const baseText = scalarText(firstValue(block, "factor")) ?? scalarText(firstValue(block, "base"));
  const base = baseText !== undefined && Number.isFinite(Number(baseText)) ? Number(baseText) : 1;
  const modifiers: WeightModifier[] = [];
  for (const entry of entriesNamed(block, "modifier")) {
    const mod = blockOf(entry.value);
    if (!mod) continue;
    const factorText = scalarText(firstValue(mod, "factor"));
    const addText = scalarText(firstValue(mod, "add"));
    const modifier: WeightModifier = { when: { allOf: [] } };
    if (factorText !== undefined && Number.isFinite(Number(factorText))) modifier.factor = Number(factorText);
    if (addText !== undefined && Number.isFinite(Number(addText))) modifier.add = Number(addText);
    modifiers.push(modifier);
  }
  return modifiers.length ? { base, modifiers } : { base };
}

function readFocus(block: ClausewitzBlock): ClausewitzFocusIR | null {
  const id = scalarText(firstValue(block, "id"));
  if (!id) return null;
  const prerequisites = entriesNamed(block, "prerequisite").map((entry) => focusIdsIn(blockOf(entry.value))).filter((g) => g.length > 0);
  const mutuallyExclusive = entriesNamed(block, "mutually_exclusive").flatMap((entry) => focusIdsIn(blockOf(entry.value)));
  const available = blockOf(firstValue(block, "available"));
  const bypass = blockOf(firstValue(block, "bypass"));
  const reward = blockOf(firstValue(block, "completion_reward"));
  return {
    id,
    x: numberOf(block, "x", 0),
    y: numberOf(block, "y", 0),
    relativePositionId: scalarText(firstValue(block, "relative_position_id")),
    cost: numberOf(block, "cost", 10),
    prerequisites,
    mutuallyExclusive,
    icon: scalarText(firstValue(block, "icon")),
    rawAvailable: available,
    rawBypass: bypass,
    rawCompletionReward: reward,
    aiWeight: parseAi(blockOf(firstValue(block, "ai_will_do"))),
  };
}

function findTag(block: ClausewitzBlock): string | undefined {
  const direct = scalarText(firstValue(block, "tag"));
  if (direct) return direct;
  for (const entry of block.entries) {
    if (isBlock(entry.value)) {
      const nested = findTag(entry.value);
      if (nested) return nested;
    }
  }
  return undefined;
}

function collectFocusBlocks(block: ClausewitzBlock, out: ClausewitzBlock[], treeMeta: { id?: string; tag?: string }) {
  for (const entry of block.entries) {
    if ((entry.key === "focus_tree" || entry.key === "joint_focus") && isBlock(entry.value)) {
      if (!treeMeta.id) {
        treeMeta.id = scalarText(firstValue(entry.value, "id")) ?? "focus_tree";
        const country = blockOf(firstValue(entry.value, "country"));
        if (country) treeMeta.tag = findTag(country);
      }
      collectFocusBlocks(entry.value, out, treeMeta);
      continue;
    }
    if (entry.key === "shared_focus" && isBlock(entry.value)) {
      const nestedFocus = entry.value.entries.some((child) => child.key === "focus" || child.key === "shared_focus");
      if (nestedFocus) {
        collectFocusBlocks(entry.value, out, treeMeta);
      } else {
        out.push(entry.value);
      }
      continue;
    }
    if ((entry.key === "focus" || entry.key === "shared_focus") && isBlock(entry.value)) {
      out.push(entry.value);
      continue;
    }
    if (isBlock(entry.value)) collectFocusBlocks(entry.value, out, treeMeta);
  }
}

function resolvePositions(focuses: ClausewitzFocusIR[]): void {
  const byId = new Map(focuses.map((f) => [f.id, f]));
  const resolved = new Map<string, { x: number; y: number }>();
  const visiting = new Set<string>();

  function abs(id: string): { x: number; y: number } {
    const cached = resolved.get(id);
    if (cached) return cached;
    const focus = byId.get(id);
    if (!focus) return { x: 0, y: 0 };
    if (visiting.has(id)) {
      const own = { x: focus.x, y: focus.y };
      resolved.set(id, own);
      return own;
    }
    visiting.add(id);
    let x = focus.x;
    let y = focus.y;
    if (focus.relativePositionId && byId.has(focus.relativePositionId)) {
      const parent = abs(focus.relativePositionId);
      x += parent.x;
      y += parent.y;
    }
    visiting.delete(id);
    const point = { x, y };
    resolved.set(id, point);
    return point;
  }

  for (const focus of focuses) {
    const point = abs(focus.id);
    focus.x = point.x;
    focus.y = point.y;
  }
}

export function extractFocusTree(source: string): ClausewitzFocusTreeIR {
  const root = parseClausewitz(source);
  const blocks: ClausewitzBlock[] = [];
  const meta: { id?: string; tag?: string } = {};
  collectFocusBlocks(root, blocks, meta);
  const focuses = blocks.map(readFocus).filter((f): f is ClausewitzFocusIR => !!f);
  resolvePositions(focuses);
  return { id: meta.id ?? "focus_tree", countryTag: meta.tag, focuses };
}

export function focusTreeToModule(tree: ClausewitzFocusTreeIR, options: ExtractOptions = {}): ExtractedModule {
  const ticksPerCost = options.ticksPerCost ?? 7;
  const loc = options.localization ?? {};
  const rawClausewitz: ExtractedModule["rawClausewitz"] = {};
  const ids = new Set(tree.focuses.map((f) => f.id));
  const focuses: FocusNode[] = tree.focuses.map((focus) => {
    rawClausewitz[focus.id] = {
      available: focus.rawAvailable,
      bypass: focus.rawBypass,
      completionReward: focus.rawCompletionReward,
    };
    const prereqs = focus.prerequisites
      .map((group) => group.filter((id) => ids.has(id)))
      .filter((group) => group.length > 0);
    const node: FocusNode = {
      id: focus.id,
      name: loc[focus.id] ?? focus.id,
      description: loc[focus.id + "_desc"] ?? "",
      durationTicks: Math.max(0, Math.round(focus.cost * ticksPerCost)),
      x: focus.x,
      y: focus.y,
      prereqs,
      effects: [],
      aiWeight: focus.aiWeight,
    };
    if (focus.icon) node.icon = focus.icon;
    const mutex = focus.mutuallyExclusive.filter((id) => ids.has(id));
    if (mutex.length) node.mutuallyExclusive = mutex;
    return node;
  });

  const tag = tree.countryTag ?? "UNK";
  const module: CountryModule = {
    id: tree.id,
    tag,
    name: loc[tree.id] ?? tree.id,
    era: options.era ?? "unknown",
    sourceMod: options.sourceMod ?? "clausewitz",
    compatibleTags: [tag],
    tags: ["clausewitz-skeleton"],
    color: "#6d7c8d",
    startingIdeology: "unknown",
    startingLeader: "unknown",
    startingFlags: [],
    startingVars: {},
    focuses,
    decisions: [],
    events: [],
  };
  return { module, tree, rawClausewitz };
}

export function extractCountryModule(source: string, options: ExtractOptions = {}): ExtractedModule {
  return focusTreeToModule(extractFocusTree(source), options);
}
