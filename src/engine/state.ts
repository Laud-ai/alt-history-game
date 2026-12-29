import type { TickUnit } from "../schema/types";

export type ChronicleKind =
  | "focus"
  | "decision"
  | "event"
  | "war"
  | "peace"
  | "faction"
  | "territory"
  | "module"
  | "ideology"
  | "leader"
  | "note";

export type ChronicleImportance = "major" | "routine";

export interface ChronicleEntry {
  tick: number;
  date: string;
  kind: ChronicleKind;
  tag: string | null;
  text: string;
  importance: ChronicleImportance;
}

export interface ActiveFocus {
  id: string;
  remaining: number;
}

export interface ActiveDecision {
  id: string;
  remaining: number;
}

export interface CountryState {
  tag: string;
  name: string;
  color: string;
  ideology: string;
  leader: string;
  flags: string[];
  vars: Record<string, number>;
  moduleIds: string[];
  completedFocuses: string[];
  bypassedFocuses: string[];
  activeFocus: ActiveFocus | null;
  activeDecisions: ActiveDecision[];
  decisionCooldowns: Record<string, number>;
  firedEvents: string[];
  /** Previous trigger truth, used so triggered-only events fire on the rising edge. */
  eventArmed: Record<string, boolean>;
  opinions: Record<string, number>;
  factionId: string | null;
}

export interface RegionState {
  id: string;
  name: string;
  ownerTag: string;
  coreTags: string[];
}

export interface FactionState {
  id: string;
  name: string;
  leaderTag: string;
  memberTags: string[];
}

export interface WarState {
  a: string;
  b: string;
}

export interface PendingFocusChoice {
  kind: "focus";
  tag: string;
  options: string[];
}

export interface PendingEventChoice {
  kind: "event";
  tag: string | null;
  eventId: string;
  title: string;
  description: string;
  options: { id: string; label: string; tooltip?: string }[];
}

export type PendingChoice = PendingFocusChoice | PendingEventChoice;

export interface WarRecord {
  a: string;
  b: string;
  startDay: number;
  deadlineDay: number;
  startDate: string;
  deadlineDate: string;
  cause: string;
}

export interface ResolvedWar extends WarRecord {
  endDay: number;
  endDate: string;
  winner: string | null;
  outcome: string;
}

export interface StoryWars {
  version: 1;
  rngState: number;
  active: WarRecord[];
  resolved: ResolvedWar[];
  lastEndedDay: Record<string, number>;
}

export interface WorldState {
  tick: number;
  date: string;
  startDate: string;
  tickUnit: TickUnit;
  seed: number;
  rngState: number;
  playerTag: string | null;
  globalFlags: string[];
  countries: Record<string, CountryState>;
  regions: Record<string, RegionState>;
  factions: Record<string, FactionState>;
  wars: WarState[];
  /** Absent in classic games and saves created before story wars. */
  storyWars?: StoryWars;
  chronicle: ChronicleEntry[];
  pending: PendingChoice[];
  firedGlobalEvents: string[];
  globalEventArmed: Record<string, boolean>;
}

export interface StepResult {
  ticksAdvanced: number;
  paused: boolean;
  pauseReason: "player-focus" | "player-event" | "player-war" | null;
}
