import type { ChronicleEntry, ChronicleKind } from "./state";

export type ChronicleFilter = "major" | "all" | "events" | "focuses" | "diplomacy";

const DIPLOMACY: ChronicleKind[] = ["war", "peace", "faction", "territory"];

export function filterChronicle(
  entries: ChronicleEntry[],
  filter: ChronicleFilter,
  selectedTag?: string | null,
): ChronicleEntry[] {
  return entries.filter((entry) => {
    if (selectedTag && entry.tag !== selectedTag) return false;
    if (filter === "all") return true;
    if (filter === "major") return entry.importance !== "routine";
    if (filter === "events") return entry.kind === "event";
    if (filter === "focuses") return entry.kind === "focus";
    if (filter === "diplomacy") return DIPLOMACY.includes(entry.kind);
    return true;
  });
}
