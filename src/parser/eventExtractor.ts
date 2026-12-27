import type { EventOption, NarrativeEvent } from "../schema/types";
import { entriesNamed, firstValue, isBlock, scalarText, type ClausewitzBlock } from "./ast";
import { parseClausewitz } from "./parse";

export interface RawEventClause {
  trigger?: ClausewitzBlock;
  immediate?: ClausewitzBlock;
  options: { name?: string; trigger?: ClausewitzBlock; effect?: ClausewitzBlock }[];
}

export interface ExtractedEvents {
  events: NarrativeEvent[];
  rawClauses: Record<string, RawEventClause>;
  warnings: string[];
}

function blockOf(value: unknown): ClausewitzBlock | undefined {
  if (value && typeof value === "object" && (value as ClausewitzBlock).kind === "block") return value as ClausewitzBlock;
  return undefined;
}

function yes(value: unknown): boolean {
  const text = scalarText(value as never);
  return text === "yes" || text === "true";
}

function chanceOf(block: ClausewitzBlock | undefined): number {
  if (!block) return 1;
  const factor = Number(scalarText(firstValue(block, "factor")) ?? scalarText(firstValue(block, "base")));
  return Number.isFinite(factor) ? Math.max(0, factor) : 1;
}

function mtthTicks(block: ClausewitzBlock | undefined): number | undefined {
  if (!block) return undefined;
  const days = Number(scalarText(firstValue(block, "days")));
  if (Number.isFinite(days)) return Math.max(0, Math.round(days));
  const weeks = Number(scalarText(firstValue(block, "weeks")));
  if (Number.isFinite(weeks)) return Math.max(0, Math.round(weeks * 7));
  const months = Number(scalarText(firstValue(block, "months")));
  if (Number.isFinite(months)) return Math.max(0, Math.round(months * 30));
  return undefined;
}

function loc(map: Record<string, string>, key: string | undefined, fallback: string): string {
  if (!key) return fallback;
  return map[key] ?? key;
}

export function extractEvents(source: string, localization: Record<string, string> = {}): ExtractedEvents {
  const root = parseClausewitz(source);
  const events: NarrativeEvent[] = [];
  const rawClauses: Record<string, RawEventClause> = {};
  const warnings: string[] = [];

  for (const entry of root.entries) {
    if ((entry.key !== "country_event" && entry.key !== "news_event") || !isBlock(entry.value)) continue;
    const block = entry.value;
    const id = scalarText(firstValue(block, "id"));
    if (!id) {
      warnings.push("Skipped an event without an id.");
      continue;
    }
    const titleKey = scalarText(firstValue(block, "title"));
    const descKey = scalarText(firstValue(block, "desc"));
    const options: EventOption[] = [];
    const rawOptions: RawEventClause["options"] = [];
    entriesNamed(block, "option").forEach((optionEntry, index) => {
      if (!isBlock(optionEntry.value)) return;
      const option = optionEntry.value;
      const name = scalarText(firstValue(option, "name"));
      const aiBlock = blockOf(firstValue(option, "ai_chance"));
      const aiScalar = Number(scalarText(firstValue(option, "ai_chance")));
      options.push({
        id: id + ".option." + (index + 1),
        label: loc(localization, name, name ?? "Option " + (index + 1)),
        effects: [],
        aiChance: aiBlock ? chanceOf(aiBlock) : Number.isFinite(aiScalar) ? Math.max(0, aiScalar) : 1,
      });
      rawOptions.push({
        name,
        trigger: blockOf(firstValue(option, "trigger")),
        effect: option,
      });
    });
    if (options.length === 0) {
      warnings.push("Event " + id + " had no options. Added a placeholder option.");
      options.push({ id: id + ".option.1", label: "Continue", effects: [], aiChance: 1 });
    }
    const event: NarrativeEvent = {
      id,
      title: loc(localization, titleKey, id),
      description: descKey ? loc(localization, descKey, "") : "",
      scope: entry.key === "news_event" ? "global" : "country",
      options,
    };
    if (firstValue(block, "is_triggered_only") !== undefined) event.isTriggeredOnly = yes(firstValue(block, "is_triggered_only"));
    if (firstValue(block, "fire_only_once") !== undefined) event.fireOnce = yes(firstValue(block, "fire_only_once"));
    const mtth = mtthTicks(blockOf(firstValue(block, "mean_time_to_happen")));
    if (mtth !== undefined) event.mtthTicks = mtth;
    events.push(event);
    rawClauses[id] = {
      trigger: blockOf(firstValue(block, "trigger")),
      immediate: blockOf(firstValue(block, "immediate")),
      options: rawOptions,
    };
  }
  return { events, rawClauses, warnings };
}
