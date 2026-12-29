import type { FocusNode } from "../schema/types";

export type Family = "democratic" | "imperialist" | "revolutionary" | "nationalist" | "extractive" | "technocratic" | "neutral";
export type ResolutionType = "annexation" | "puppet" | "elections" | "revolution" | "concessions" | "protectorate" | "neutral" | "local";

export interface PowerBase {
  value: number;
  reason: string;
  /** Historical level this base drifts back toward. Absent in earlier visual novel saves. */
  rooted?: number;
}

export interface CivilFaction {
  id: string;
  name: string;
  family: Family;
  ideology: string;
  localSupport: number;
}

export interface Backer {
  tag: string;
  factionId: string;
  weight: number;
  reason: string;
  reinforced?: boolean;
}

export interface DrawEntrant {
  id: string;
  label: string;
  factionId: string;
  backer: string | null;
  weight: number;
  detail: string;
}

export interface DrawResult {
  roll: number;
  total: number;
  winnerId: string;
  entrants: DrawEntrant[];
}

export interface ConflictResolution {
  type: ResolutionType;
  winnerFaction: string;
  winnerName: string;
  backer: string | null;
  endDay: number;
  endDate: string;
  draw: DrawResult | null;
  text: string;
}

export interface BackedConflict {
  id: string;
  tag: string;
  area: string;
  kind: "collapse" | "crisis";
  startDay: number;
  startDate: string;
  deadlineDay: number;
  cause: string;
  factions: CivilFaction[];
  backers: Backer[];
  abstained: string[];
  eligible: string[];
  resolution: ConflictResolution | null;
  followUpDay: number;
  followUp: string | null;
}

export interface NovelOption {
  id: string;
  label: string;
  description: string;
  action: string;
  value?: string;
}

export interface NovelPrompt {
  eventId: string;
  tag: string;
  kind: string;
  title: string;
  conflictId?: string;
  other?: string;
  reference?: string;
  options: NovelOption[];
}

export interface NewsItem {
  id: number;
  day: number;
  date: string;
  kind: string;
  tag: string | null;
  title: string;
  text: string;
  conflictId?: string;
}

export interface Dependency {
  overlord: string;
  type: "annexed" | "puppet" | "aligned";
}

export interface FinalContest {
  a: string;
  b: string;
  aName: string;
  bName: string;
  startDay: number;
  endDay: number;
  deadlineDay: number;
  boostA: number;
  boostB: number;
  winner: string | null;
  draw: DrawResult | null;
  text: string | null;
}

export interface VisualNovelState {
  version: 1;
  rngState: number;
  enabledDay: number;
  tension: number;
  phase: "struggles" | "escalation" | "gathering" | "final" | "after";
  areas: Record<string, Record<string, PowerBase>>;
  countryAreas: Record<string, string>;
  lightweight: string[];
  conflicts: BackedConflict[];
  nextConflictDay: number;
  queuedCollapses: { tag: string; cause: string }[];
  lastConflict: Record<string, number>;
  dependencies: Record<string, Dependency>;
  blocs: Record<string, { family: Family | "custom"; color: string; subjects?: string[] }>;
  blocJoined: Record<string, number>;
  blocChanges: number;
  extraFocuses: Record<string, FocusNode[]>;
  chapters: Record<string, number>;
  knownIdeologies: Record<string, string>;
  prompts: NovelPrompt[];
  news: NewsItem[];
  nextNewsDay: number;
  nextStoryDay: number;
  storyCount: number;
  lastTemplates: string[];
  foreignChanges: { tag: string; from: string; to: string; day: number }[];
  cooldowns: Record<string, number>;
  final: FinalContest | null;
  sequence: number;
}
