/** Standardized modular JSON schema for country modules and scenarios. */

export type TickUnit = "day" | "week";
export type EventScope = "country" | "global";
export type CompareOp = "<" | "<=" | "==" | "!=" | ">=" | ">";

export type Condition =
  | { allOf: Condition[] }
  | { anyOf: Condition[] }
  | { not: Condition }
  | { hasFlag: string; tag?: string }
  | { hasGlobalFlag: string }
  | { ideologyIs: string; tag?: string }
  | { varCompare: { var: string; op: CompareOp; value: number; tag?: string } }
  | { focusCompleted: string; tag?: string }
  | { dateAfter: string }
  | { dateBefore: string }
  | { atWarWith: string; tag?: string }
  | { inFaction: string; tag?: string }
  | { controlsRegion: string; tag?: string }
  | { randomChance: number };

export interface WeightModifier {
  when: Condition;
  add?: number;
  factor?: number;
}

export interface AiWeight {
  base: number;
  modifiers?: WeightModifier[];
}

export type Effect =
  | { setFlag: string; tag?: string }
  | { clearFlag: string; tag?: string }
  | { setGlobalFlag: string }
  | { clearGlobalFlag: string }
  | { setVar: { var: string; value: number; tag?: string } }
  | { addVar: { var: string; value: number; tag?: string } }
  | { setIdeology: string; tag?: string }
  | { setLeader: string; tag?: string }
  | { completeFocus: string; tag?: string }
  | { swapModule: string; tag?: string }
  | { stackModule: string; tag?: string }
  | { fireEvent: string; tag?: string }
  | { transferRegion: { region: string; to: string } }
  | { createFaction: { id: string; name?: string; leader?: string } }
  | { joinFaction: { faction: string; tag?: string } }
  | { leaveFaction: true | { tag?: string }; tag?: string }
  | { declareWar: { target: string; tag?: string } }
  | { makePeace: { target: string; tag?: string } }
  | { setOpinion: { target: string; value: number; tag?: string } }
  | { logChronicle: string }
  | { randomList: RandomOutcome[] };

export interface RandomOutcome {
  weight: number;
  effects: Effect[];
}

export interface FocusNode {
  id: string;
  name: string;
  description: string;
  icon?: string;
  durationTicks: number;
  x: number;
  y: number;
  /** AND of OR-groups, matching HOI4 prerequisite blocks. */
  prereqs: string[][];
  mutuallyExclusive?: string[];
  available?: Condition;
  bypass?: Condition;
  effects: Effect[];
  aiWeight: AiWeight;
}

export interface Decision {
  id: string;
  category: string;
  name: string;
  description: string;
  visible?: Condition;
  available?: Condition;
  costVar?: string;
  cost?: number;
  cooldownTicks?: number;
  /** When set, the decision stays active this many ticks, then removeEffects run. */
  durationTicks?: number;
  effects: Effect[];
  removeEffects?: Effect[];
  aiWeight: AiWeight;
}

export interface EventOption {
  id: string;
  label: string;
  tooltip?: string;
  available?: Condition;
  effects: Effect[];
  aiChance: number;
}

export interface NarrativeEvent {
  id: string;
  title: string;
  description: string;
  scope: EventScope;
  isTriggeredOnly?: boolean;
  fireOnce?: boolean;
  trigger?: Condition;
  mtthTicks?: number;
  options: EventOption[];
}

export interface ChainNext {
  moduleId: string;
  weight?: number;
}

export interface CountryModule {
  id: string;
  tag: string;
  name: string;
  era: string;
  sourceMod: string;
  compatibleTags: string[];
  tags: string[];
  color: string;
  startingIdeology: string;
  startingLeader: string;
  startingFlags: string[];
  startingVars: Record<string, number>;
  focuses: FocusNode[];
  decisions: Decision[];
  events: NarrativeEvent[];
  replacesModuleId?: string;
  stackable?: boolean;
  chainNext?: string | ChainNext[];
}

export interface RegionDef {
  id: string;
  name: string;
  initialOwnerTag: string;
  coreTags: string[];
}

export interface FactionDef {
  id: string;
  name: string;
  leaderTag: string;
  memberTags: string[];
}

export interface WarDef {
  attackerTag: string;
  defenderTag: string;
}

export interface CountrySlot {
  tag: string;
  moduleIds: string[];
  name?: string;
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  description: string;
  startDate: string;
  tickUnit: TickUnit;
  globalFlags: string[];
  regions: RegionDef[];
  factions: FactionDef[];
  wars: WarDef[];
  countrySlots: CountrySlot[];
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
}
