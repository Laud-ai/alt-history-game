import type { AiWeight, Decision } from "../schema/types";
import { firstValue, isBlock, scalarText, type ClausewitzBlock } from "./ast";
import { parseClausewitz } from "./parse";

export interface RawDecisionClause {
  visible?: ClausewitzBlock;
  available?: ClausewitzBlock;
  completeEffect?: ClausewitzBlock;
  removeEffect?: ClausewitzBlock;
  aiWillDo?: ClausewitzBlock;
}

export interface ExtractedDecisions {
  decisions: Decision[];
  rawClauses: Record<string, RawDecisionClause>;
  warnings: string[];
}

function blockOf(value: unknown): ClausewitzBlock | undefined {
  if (value && typeof value === "object" && (value as ClausewitzBlock).kind === "block") return value as ClausewitzBlock;
  return undefined;
}

function numberOf(block: ClausewitzBlock, key: string): number | undefined {
  const n = Number(scalarText(firstValue(block, key)));
  return Number.isFinite(n) ? n : undefined;
}

function aiWeightOf(block: ClausewitzBlock | undefined): AiWeight {
  if (!block) return { base: 1 };
  const base = numberOf(block, "factor") ?? numberOf(block, "base") ?? 1;
  return { base };
}

function looksLikeDecision(block: ClausewitzBlock): boolean {
  return ["cost", "days_remove", "days_re_enable", "complete_effect", "available", "visible", "ai_will_do", "icon"].some(
    (key) => firstValue(block, key) !== undefined,
  );
}

export function extractDecisions(source: string, localization: Record<string, string> = {}): ExtractedDecisions {
  const root = parseClausewitz(source);
  const decisions: Decision[] = [];
  const rawClauses: Record<string, RawDecisionClause> = {};
  const warnings: string[] = [];

  for (const categoryEntry of root.entries) {
    if (!categoryEntry.key || !isBlock(categoryEntry.value)) continue;
    const category = categoryEntry.value;
    for (const decisionEntry of category.entries) {
      if (!decisionEntry.key || !isBlock(decisionEntry.value)) continue;
      const block = decisionEntry.value;
      if (!looksLikeDecision(block)) continue;
      const id = decisionEntry.key;
      const decision: Decision = {
        id,
        category: categoryEntry.key,
        name: localization[id] ?? id,
        description: localization[id + "_desc"] ?? "",
        effects: [],
        aiWeight: aiWeightOf(blockOf(firstValue(block, "ai_will_do"))),
      };
      const cost = numberOf(block, "cost");
      if (cost !== undefined) {
        decision.cost = cost;
        decision.costVar = "political_power";
      }
      const cooldown = numberOf(block, "days_re_enable");
      if (cooldown !== undefined) decision.cooldownTicks = Math.max(0, Math.round(cooldown));
      const duration = numberOf(block, "days_remove");
      if (duration !== undefined) decision.durationTicks = Math.max(0, Math.round(duration));
      decisions.push(decision);
      rawClauses[id] = {
        visible: blockOf(firstValue(block, "visible")),
        available: blockOf(firstValue(block, "available")),
        completeEffect: blockOf(firstValue(block, "complete_effect")),
        removeEffect: blockOf(firstValue(block, "remove_effect")),
        aiWillDo: blockOf(firstValue(block, "ai_will_do")),
      };
    }
  }
  if (decisions.length === 0) warnings.push("No decision blocks were found.");
  return { decisions, rawClauses, warnings };
}
