import type {
  AiWeight,
  Condition,
  CountryModule,
  Decision,
  Effect,
  EventOption,
  FocusNode,
  NarrativeEvent,
  ScenarioDefinition,
} from "../schema/types";
import { addDays, compareIso } from "./dates";
import { Mulberry32 } from "./rng";
import { decodeHistory, encodeHistory, type EncodedSnapshot } from "./historyCodec";
import { advanceStoryWars, enableStoryWars, syncStoryWars } from "./wars";
import { advanceStoryChoices, enableStoryChoices, resolveStoryChoice } from "./storyChoices";
import {
  advanceVisualNovel, clearNovelPrompts, convertDeclaredWar, createChapter, enableVisualNovel,
  onNovelFocusComplete, resolveNovelPrompt, scaledFocusDuration, takeNovelDecision,
} from "./visualNovel";
import type {
  ChronicleKind,
  CountryState,
  PendingChoice,
  StepResult,
  WorldState,
} from "./state";

export interface EngineOptions {
  visualNovel?: boolean;
  storyChoices?: boolean;
  storyWars?: boolean;
  seed?: number;
  playerTag?: string | null;
  autoPause?: boolean;
  modules: CountryModule[];
  scenario: ScenarioDefinition;
}

interface QueuedEvent {
  event: NarrativeEvent;
  tag: string | null;
  moduleId: string;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function cloneSnapshotState(state: WorldState, rngState: number): WorldState {
  const countries: WorldState["countries"] = {};
  for (const tag of Object.keys(state.countries)) {
    const country = state.countries[tag]!;
    countries[tag] = {
      ...country,
      flags: country.flags.slice(),
      vars: { ...country.vars },
      moduleIds: country.moduleIds.slice(),
      completedFocuses: country.completedFocuses.slice(),
      bypassedFocuses: country.bypassedFocuses.slice(),
      activeFocus: country.activeFocus ? { ...country.activeFocus } : null,
      activeDecisions: country.activeDecisions.map((item) => ({ ...item })),
      decisionCooldowns: { ...country.decisionCooldowns },
      firedEvents: country.firedEvents.slice(),
      eventArmed: { ...country.eventArmed },
      opinions: { ...country.opinions },
    };
  }
  const regions: WorldState["regions"] = {};
  for (const id of Object.keys(state.regions)) {
    const region = state.regions[id]!;
    regions[id] = { ...region, coreTags: region.coreTags.slice() };
  }
  const factions: WorldState["factions"] = {};
  for (const id of Object.keys(state.factions)) {
    const faction = state.factions[id]!;
    factions[id] = { ...faction, memberTags: faction.memberTags.slice() };
  }
  return {
    ...state,
    ...(state.storyWars ? { storyWars: structuredClone(state.storyWars) } : {}),
    ...(state.storyChoices ? { storyChoices: structuredClone(state.storyChoices) } : {}),
    ...(state.visualNovel ? { visualNovel: structuredClone(state.visualNovel) } : {}),
    rngState,
    globalFlags: state.globalFlags.slice(),
    countries,
    regions,
    factions,
    wars: state.wars.map((war) => ({ ...war })),
    chronicle: [],
    pending: structuredClone(state.pending),
    firedGlobalEvents: state.firedGlobalEvents.slice(),
    globalEventArmed: { ...state.globalEventArmed },
  };
}

function sortedTags(countries: Record<string, CountryState>): string[] {
  return Object.keys(countries).sort();
}

function warKey(a: string, b: string): string {
  return a < b ? a + "|" + b : b + "|" + a;
}

export interface WorldSnapshot {
  tick: number;
  date: string;
  major: boolean;
  state: WorldState;
  chronicleLength?: number;
}

export interface SaveFile {
  kind: "alt-history-save";
  version: 1;
  state: WorldState;
  /** Full snapshots, or delta-encoded snapshots in saves exported by newer versions. */
  history: EncodedSnapshot[];
}

export class SimulationEngine {
  readonly modules = new Map<string, CountryModule>();
  state: WorldState;
  autoPause: boolean;
  private rng: Mulberry32;
  private focusIndex = new Map<string, FocusNode>();
  private decisionIndex = new Map<string, Decision>();
  private eventIndex = new Map<string, NarrativeEvent>();
  private forcedEvents: QueuedEvent[] = [];
  history: WorldSnapshot[] = [];
  private chronicleArchive: WorldState["chronicle"] = [];
  /** When set, randomChance reads this copy and leaves the simulation RNG untouched. */
  private previewRng: Mulberry32 | null = null;

  constructor(options: EngineOptions) {
    for (const mod of options.modules) this.modules.set(mod.id, mod);
    this.autoPause = options.autoPause ?? true;
    const seed = options.seed ?? 1;
    this.rng = new Mulberry32(seed);
    this.state = this.buildInitial(options.scenario, seed, options.playerTag ?? null);
    if (options.storyWars) enableStoryWars(this.state);
    if (options.storyChoices) enableStoryChoices(this.state);
    if (options.visualNovel) enableVisualNovel(this.state);
    this.reindex();
    this.recordSnapshot(false);
  }

  private buildInitial(scenario: ScenarioDefinition, seed: number, playerTag: string | null): WorldState {
    const countries: Record<string, CountryState> = {};
    for (const slot of scenario.countrySlots) {
      const mods = slot.moduleIds.map((id) => this.modules.get(id)).filter((m): m is CountryModule => !!m);
      const primary = mods[0];
      const flags = new Set<string>();
      const vars: Record<string, number> = {};
      for (const mod of mods) {
        for (const f of mod.startingFlags) flags.add(f);
        Object.assign(vars, mod.startingVars);
      }
      countries[slot.tag] = {
        tag: slot.tag,
        name: slot.name ?? primary?.name ?? slot.tag,
        color: primary?.color ?? "#888888",
        ideology: primary?.startingIdeology ?? "neutral",
        leader: primary?.startingLeader ?? "",
        flags: [...flags],
        vars,
        moduleIds: [...slot.moduleIds],
        completedFocuses: [],
        bypassedFocuses: [],
        activeFocus: null,
        activeDecisions: [],
        decisionCooldowns: {},
        firedEvents: [],
        eventArmed: {},
        opinions: {},
        factionId: null,
      };
    }

    const regions: WorldState["regions"] = {};
    for (const region of scenario.regions) {
      regions[region.id] = {
        id: region.id,
        name: region.name,
        ownerTag: region.initialOwnerTag,
        coreTags: [...region.coreTags],
      };
    }

    const factions: WorldState["factions"] = {};
    for (const faction of scenario.factions) {
      factions[faction.id] = {
        id: faction.id,
        name: faction.name,
        leaderTag: faction.leaderTag,
        memberTags: [...faction.memberTags],
      };
      for (const tag of faction.memberTags) {
        const country = countries[tag];
        if (country) country.factionId = faction.id;
      }
    }

    const wars = scenario.wars.map((w) => ({ a: w.attackerTag, b: w.defenderTag }));

    return {
      tick: 0,
      date: scenario.startDate,
      startDate: scenario.startDate,
      tickUnit: scenario.tickUnit,
      seed,
      rngState: seed >>> 0,
      playerTag,
      globalFlags: [...scenario.globalFlags],
      countries,
      regions,
      factions,
      wars,
      chronicle: [],
      pending: [],
      firedGlobalEvents: [],
      globalEventArmed: {},
    };
  }

  private reindex() {
    this.focusIndex.clear();
    this.decisionIndex.clear();
    this.eventIndex.clear();
    for (const mod of this.modules.values()) {
      for (const focus of mod.focuses) this.focusIndex.set(focus.id, focus);
      for (const decision of mod.decisions) this.decisionIndex.set(decision.id, decision);
      for (const event of mod.events) this.eventIndex.set(event.id, event);
    }
  }

  enableWarStories(): void {
    enableStoryWars(this.state);
    this.recordSnapshot(false);
  }

  enableContinuingStory(): void {
    enableStoryWars(this.state);
    enableStoryChoices(this.state);
    this.recordSnapshot(false);
  }

  enableVisualNovel(): void {
    enableVisualNovel(this.state);
    this.recordSnapshot(false);
  }

  takeNovelDecision(id: string): boolean {
    const done = takeNovelDecision(this.state, id);
    if (done) this.recordSnapshot(true);
    return done;
  }

  private findFocus(tag: string, id: string): FocusNode | undefined {
    return this.focusIndex.get(id) ?? this.state.visualNovel?.extraFocuses[tag]?.find((f) => f.id === id);
  }

  focusDuration(focus: FocusNode): number {
    if (focus.id.startsWith("vn_")) return focus.durationTicks;
    return scaledFocusDuration(this.state, focus.durationTicks);
  }

  snapshot(): WorldState {
    const snap = clone(this.state);
    snap.rngState = this.rng.state;
    return snap;
  }

  restore(snapshot: WorldState) {
    this.state = clone(snapshot);
    this.rng = new Mulberry32(snapshot.rngState);
    this.rng.state = snapshot.rngState;
    this.forcedEvents = [];
    this.reindex();
  }

  exportSave(): SaveFile {
    const current = this.snapshot();
    const history: WorldSnapshot[] = this.history.map((snap) => {
        const chronicle = snap.state.chronicle.length > 0
          ? snap.state.chronicle
          : this.chronicleArchive.slice(0, snap.chronicleLength ?? 0);
        const compact = cloneSnapshotState(snap.state, snap.state.rngState);
        let share = chronicle.length <= current.chronicle.length;
        if (share) {
          for (let i = 0; i < chronicle.length; i++) {
            const x = chronicle[i]!;
            const y = current.chronicle[i]!;
            if (x.tick !== y.tick || x.date !== y.date || x.kind !== y.kind || x.tag !== y.tag || x.text !== y.text || x.importance !== y.importance) {
              share = false;
              break;
            }
          }
        }
        if (!share) compact.chronicle = clone(chronicle);
        return {
          tick: snap.tick,
          date: snap.date,
          major: snap.major,
          state: compact,
          ...(share ? { chronicleLength: chronicle.length } : {}),
        };
      });
    return {
      kind: "alt-history-save",
      version: 1,
      state: current,
      history: encodeHistory(history),
    };
  }

  materialize(snap: WorldSnapshot): WorldState {
    const state = clone(snap.state);
    if (state.chronicle.length === 0 && (snap.chronicleLength ?? 0) > 0) {
      state.chronicle = this.chronicleArchive.slice(0, snap.chronicleLength).map((entry) => ({ ...entry }));
    }
    return state;
  }

  restoreCheckpoint(index: number) {
    const snap = this.history[index];
    if (!snap) return;
    this.restore(this.materialize(snap));
  }

  loadSave(save: SaveFile) {
    this.restore(save.state);
    this.chronicleArchive = this.state.chronicle;
    this.history = decodeHistory(save.history);
    if (this.history.length === 0) this.recordSnapshot(false);
  }

  captureCheckpoint() {
    this.recordSnapshot(false);
  }

  truncateHistoryAfter(tick: number) {
    this.chronicleArchive = this.state.chronicle;
    this.history = this.history.filter((snap) => snap.tick <= tick);
    const last = this.history[this.history.length - 1];
    if (!last || last.tick !== this.state.tick) this.recordSnapshot(false);
  }

  private recordSnapshot(major: boolean) {
    if (this.state.chronicle.length >= this.chronicleArchive.length) this.chronicleArchive = this.state.chronicle;
    const chronicleLength = this.state.chronicle.length;
    const compact = cloneSnapshotState(this.state, this.rng.state);
    const last = this.history[this.history.length - 1];
    if (last && last.tick === this.state.tick) {
      last.major = last.major || major;
      last.date = this.state.date;
      last.state = compact;
      last.chronicleLength = chronicleLength;
      return;
    }
    this.history.push({
      tick: this.state.tick,
      date: this.state.date,
      major,
      state: compact,
      chronicleLength,
    });
    this.thinHistory();
  }

  private thinHistory() {
    if (this.history.length <= 200) return;
    const kept = this.history.filter((_snap, index) => index === 0 || index === this.history.length - 1 || index % 2 === 0);
    this.history = kept.length <= 200 ? kept : [kept[0]!, ...kept.slice(-(199))];
  }

  getChronicle() {
    return this.state.chronicle;
  }

  getPending(): PendingChoice[] {
    return this.state.pending;
  }

  isPaused(): boolean {
    return this.autoPause && this.state.pending.length > 0;
  }

  focusesOf(tag: string): FocusNode[] {
    const country = this.state.countries[tag];
    if (!country) return [];
    const out: FocusNode[] = [];
    const seen = new Set<string>();
    for (const id of country.moduleIds) {
      const mod = this.modules.get(id);
      if (!mod) continue;
      for (const focus of mod.focuses) {
        if (seen.has(focus.id)) continue;
        seen.add(focus.id);
        out.push(focus);
      }
    }
    const extra = this.state.visualNovel?.extraFocuses[tag];
    if (extra) out.push(...extra);
    return out;
  }

  decisionsOf(tag: string): Decision[] {
    const country = this.state.countries[tag];
    if (!country) return [];
    const out: Decision[] = [];
    const seen = new Set<string>();
    for (const id of country.moduleIds) {
      const mod = this.modules.get(id);
      if (!mod) continue;
      for (const decision of mod.decisions) {
        if (seen.has(decision.id)) continue;
        seen.add(decision.id);
        out.push(decision);
      }
    }
    return out;
  }

  eventsOf(tag: string): NarrativeEvent[] {
    const country = this.state.countries[tag];
    if (!country) return [];
    const out: NarrativeEvent[] = [];
    const seen = new Set<string>();
    for (const id of country.moduleIds) {
      const mod = this.modules.get(id);
      if (!mod) continue;
      for (const event of mod.events) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        out.push(event);
      }
    }
    return out;
  }

  availableFocuses(tag: string): FocusNode[] {
    return this.focusesOf(tag).filter((focus) => this.isFocusAvailable(tag, focus));
  }

  availableDecisions(tag: string): Decision[] {
    return this.decisionsOf(tag).filter((decision) => this.isDecisionAvailable(tag, decision));
  }

  /** Read-only UI query. Does not advance the simulation RNG. */
  getAvailableFocuses(tag: string): FocusNode[] {
    return this.withPreviewRng(() => this.availableFocuses(tag));
  }

  /** Read-only UI query. Does not advance the simulation RNG. */
  getAvailableDecisions(tag: string): Decision[] {
    return this.withPreviewRng(() => this.availableDecisions(tag));
  }

  /** Read-only condition check for UI. Does not advance the simulation RNG. */
  peekCondition(condition: Condition, tag: string): boolean {
    return this.withPreviewRng(() => this.evalCondition(condition, tag));
  }

  setPlayerTag(tag: string | null) {
    if (this.state.visualNovel && this.state.playerTag !== tag) clearNovelPrompts(this.state, tag);
    this.state.playerTag = tag;
    if (tag === null) this.state.pending = this.state.pending.filter((p) => p.kind !== "focus");
  }

  setAutoPause(value: boolean) {
    this.autoPause = value;
  }

  private withPreviewRng<T>(fn: () => T): T {
    const preview = new Mulberry32(this.rng.state);
    preview.state = this.rng.state;
    this.previewRng = preview;
    try {
      return fn();
    } finally {
      this.previewRng = null;
    }
  }

  chooseFocus(focusId: string): boolean {
    const tag = this.state.playerTag;
    if (!tag) return false;
    const country = this.state.countries[tag];
    if (!country || country.activeFocus) return false;
    const focus = this.focusesOf(tag).find((f) => f.id === focusId);
    if (!focus || !this.isFocusAvailable(tag, focus)) return false;
    this.startFocus(tag, focus);
    this.state.pending = this.state.pending.filter((p) => !(p.kind === "focus" && p.tag === tag));
    return true;
  }

  takeDecision(decisionId: string, tag = this.state.playerTag): boolean {
    if (!tag) return false;
    const decision = this.decisionsOf(tag).find((d) => d.id === decisionId);
    if (!decision || !this.isDecisionAvailable(tag, decision)) return false;
    this.activateDecision(tag, decision);
    return true;
  }

  chooseEventOption(eventId: string, optionId: string): boolean {
    if (this.state.visualNovel && eventId.startsWith("vn:")) {
      const resolved = resolveNovelPrompt(this.state, eventId, optionId);
      if (resolved) this.recordSnapshot(true);
      return resolved;
    }
    if (this.state.storyChoices?.current?.eventId === eventId) {
      const resolved = resolveStoryChoice(this.state, eventId, optionId, (kind, tag, id) => {
        if (kind === "join" && id) this.joinFaction(tag, id);
        else if (kind === "leave") this.leaveFaction(tag);
      });
      if (resolved) this.recordSnapshot(true);
      return resolved;
    }
    const idx = this.state.pending.findIndex((p) => p.kind === "event" && p.eventId === eventId);
    if (idx < 0) return false;
    const pending = this.state.pending[idx]!;
    if (pending.kind !== "event") return false;
    const event = this.eventIndex.get(eventId);
    if (!event) return false;
    const option = event.options.find((o) => o.id === optionId);
    if (!option) return false;
    const tag = pending.tag ?? this.state.playerTag ?? sortedTags(this.state.countries)[0] ?? null;
    if (option.available && tag && !this.evalCondition(option.available, tag)) return false;
    if (tag) this.applyEffects(option.effects, tag);
    this.markEventFired(event, pending.tag);
    this.log("event", pending.tag, event.title + ": " + option.label);
    this.state.pending.splice(idx, 1);
    return true;
  }

  step(n = 1): StepResult {
    let advanced = 0;
    for (let i = 0; i < n; i++) {
      if (this.isPaused()) {
        return { ticksAdvanced: advanced, paused: true, pauseReason: this.pauseReason() };
      }
      const chronicleBefore = this.state.chronicle.length;
      this.tickOnce();
      advanced++;
      if (this.autoPause && this.state.storyWars && this.state.playerTag && !this.isPaused()) {
        const player = this.state.playerTag;
        const warChange = this.state.chronicle.slice(chronicleBefore).some((entry) => {
          if (entry.kind !== "war" && entry.kind !== "peace") return false;
          const wars = this.state.storyWars!;
          return [...wars.active, ...wars.resolved].some((w) =>
            (w.a === player || w.b === player) &&
            ((entry.kind === "war" && entry.text === w.cause) ||
             (entry.kind === "peace" && "outcome" in w && entry.text === w.outcome)));
        });
        if (warChange) return { ticksAdvanced: advanced, paused: true, pauseReason: "player-war" };
      }
      if (this.isPaused()) {
        return { ticksAdvanced: advanced, paused: true, pauseReason: this.pauseReason() };
      }
    }
    return { ticksAdvanced: advanced, paused: this.isPaused(), pauseReason: this.isPaused() ? this.pauseReason() : null };
  }

  private pauseReason(): "player-focus" | "player-event" | null {
    if (this.state.pending.some((p) => p.kind === "event")) return "player-event";
    if (this.state.pending.some((p) => p.kind === "focus")) return "player-focus";
    return null;
  }

  private tickOnce() {
    const chronicleBefore = this.state.chronicle.length;
    this.state.tick += 1;
    const days = this.state.tickUnit === "week" ? 7 : 1;
    this.state.date = addDays(this.state.date, days);
    this.state.pending = this.state.pending.filter((p) => p.kind === "event");

    this.advanceFocuses();
    this.pickFocuses();
    this.advanceDecisions();
    this.pickDecisions();
    this.resolveEvents();
    if (this.state.visualNovel) advanceVisualNovel(this.state);
    else {
      advanceStoryWars(this.state);
      advanceStoryChoices(this.state);
    }
    this.state.rngState = this.rng.state;
    const major = this.state.chronicle.slice(chronicleBefore).some((entry) => entry.importance === "major");
    if (this.state.tick % 7 === 0 || major) this.recordSnapshot(major);
  }

  private advanceFocuses() {
    const completions: { tag: string; focus: FocusNode; bypassed: boolean }[] = [];
    for (const tag of sortedTags(this.state.countries)) {
      const country = this.state.countries[tag]!;
      if (!country.activeFocus) continue;
      const focus = this.findFocus(tag, country.activeFocus.id);
      if (!focus) {
        country.activeFocus = null;
        continue;
      }
      if (focus.bypass && this.evalCondition(focus.bypass, tag)) {
        completions.push({ tag, focus, bypassed: true });
        continue;
      }
      country.activeFocus.remaining -= 1;
      if (country.activeFocus.remaining <= 0) completions.push({ tag, focus, bypassed: false });
    }
    for (const item of completions) this.completeFocus(item.tag, item.focus, item.bypassed);
  }

  private pickFocuses() {
    for (const tag of sortedTags(this.state.countries)) {
      const country = this.state.countries[tag]!;
      if (country.activeFocus) continue;
      let options = this.availableFocuses(tag);
      if (this.state.visualNovel) {
        if (options.length === 0) {
          createChapter(this.state, tag);
          options = this.availableFocuses(tag);
        }
        const chapter = options.filter((f) => f.id.startsWith("vn_"));
        if (chapter.length) options = chapter;
        if (options.length === 1 && this.state.playerTag === tag) {
          this.startFocus(tag, options[0]!);
          continue;
        }
      }
      // Instant bypass of an available focus that is not yet active.
      const bypassable = options.filter((f) => f.bypass && this.evalCondition(f.bypass, tag));
      if (bypassable.length > 0) {
        this.completeFocus(tag, bypassable[0]!, true);
        continue;
      }
      if (options.length === 0) continue;
      if (this.state.playerTag === tag) {
        this.state.pending.push({ kind: "focus", tag, options: options.map((f) => f.id) });
        continue;
      }
      const picked = this.rng.pickWeighted(options, (f) => this.weightOf(f.aiWeight, tag));
      if (picked) this.startFocus(tag, picked);
    }
  }

  private startFocus(tag: string, focus: FocusNode) {
    const country = this.state.countries[tag]!;
    if (focus.bypass && this.evalCondition(focus.bypass, tag)) {
      this.completeFocus(tag, focus, true);
      return;
    }
    if (focus.durationTicks <= 0) {
      this.completeFocus(tag, focus, false);
      return;
    }
    country.activeFocus = { id: focus.id, remaining: this.state.visualNovel ? this.focusDuration(focus) : focus.durationTicks };
  }

  private completeFocus(tag: string, focus: FocusNode, bypassed: boolean) {
    const country = this.state.countries[tag];
    if (!country) return;
    country.activeFocus = null;
    if (!country.completedFocuses.includes(focus.id)) country.completedFocuses.push(focus.id);
    if (bypassed && !country.bypassedFocuses.includes(focus.id)) country.bypassedFocuses.push(focus.id);
    this.applyEffects(focus.effects, tag);
    if (this.state.visualNovel) onNovelFocusComplete(this.state, tag, focus);
    this.log("focus", tag, (bypassed ? "Bypassed focus: " : "Completed focus: ") + focus.name, "major");
  }

  private isFocusAvailable(tag: string, focus: FocusNode): boolean {
    const country = this.state.countries[tag];
    if (!country) return false;
    if (country.completedFocuses.includes(focus.id)) return false;
    if (country.activeFocus?.id === focus.id) return false;
    for (const group of focus.prereqs) {
      if (!group.some((id) => country.completedFocuses.includes(id))) return false;
    }
    const exclusive = new Set(focus.mutuallyExclusive ?? []);
    for (const other of this.focusesOf(tag)) {
      if (other.mutuallyExclusive?.includes(focus.id)) exclusive.add(other.id);
    }
    for (const id of exclusive) {
      if (country.completedFocuses.includes(id)) return false;
      if (country.activeFocus?.id === id) return false;
    }
    if (focus.available && !this.evalCondition(focus.available, tag)) return false;
    return true;
  }

  private advanceDecisions() {
    for (const tag of sortedTags(this.state.countries)) {
      const country = this.state.countries[tag]!;
      for (const key of Object.keys(country.decisionCooldowns)) {
        country.decisionCooldowns[key] = (country.decisionCooldowns[key] ?? 0) - 1;
        if ((country.decisionCooldowns[key] ?? 0) <= 0) delete country.decisionCooldowns[key];
      }
      const still: typeof country.activeDecisions = [];
      const expired: string[] = [];
      for (const active of country.activeDecisions) {
        active.remaining -= 1;
        if (active.remaining <= 0) expired.push(active.id);
        else still.push(active);
      }
      country.activeDecisions = still;
      for (const id of expired) {
        const decision = this.decisionIndex.get(id);
        if (decision?.removeEffects) this.applyEffects(decision.removeEffects, tag);
        if (decision) this.log("decision", tag, "Decision ended: " + decision.name);
      }
    }
  }

  private pickDecisions() {
    const picks: { tag: string; decision: Decision }[] = [];
    for (const tag of sortedTags(this.state.countries)) {
      if (this.state.playerTag === tag) continue;
      if (this.state.visualNovel) {
        const v = this.state.visualNovel;
        const day = this.state.tick * (this.state.tickUnit === "week" ? 7 : 1);
        const key = tag + ":ai_decision";
        if (v.cooldowns[key] === undefined) {
          v.cooldowns[key] = day + 60 + (tag.charCodeAt(0) + tag.charCodeAt(tag.length - 1)) % 60;
          continue;
        }
        if (day < v.cooldowns[key]!) continue;
        v.cooldowns[key] = day + 120;
      }
      const options = this.availableDecisions(tag).filter((d) => this.weightOf(d.aiWeight, tag) > 0);
      if (options.length === 0) continue;
      const picked = this.rng.pickWeighted(options, (d) => this.weightOf(d.aiWeight, tag));
      if (picked) picks.push({ tag, decision: picked });
    }
    for (const pick of picks) this.activateDecision(pick.tag, pick.decision);
  }

  private isDecisionAvailable(tag: string, decision: Decision): boolean {
    const country = this.state.countries[tag];
    if (!country) return false;
    if ((country.decisionCooldowns[decision.id] ?? 0) > 0) return false;
    if (country.activeDecisions.some((d) => d.id === decision.id)) return false;
    if (decision.visible && !this.evalCondition(decision.visible, tag)) return false;
    if (decision.available && !this.evalCondition(decision.available, tag)) return false;
    if (decision.costVar && decision.cost !== undefined) {
      const have = country.vars[decision.costVar] ?? 0;
      if (have < decision.cost) return false;
    }
    return true;
  }

  private activateDecision(tag: string, decision: Decision) {
    const country = this.state.countries[tag]!;
    if (decision.costVar && decision.cost !== undefined) {
      country.vars[decision.costVar] = (country.vars[decision.costVar] ?? 0) - decision.cost;
    }
    this.applyEffects(decision.effects, tag);
    const scale = this.state.visualNovel ? 6 : 1;
    if (decision.cooldownTicks && decision.cooldownTicks > 0) {
      country.decisionCooldowns[decision.id] = decision.cooldownTicks * scale;
    }
    if (decision.durationTicks && decision.durationTicks > 0) {
      country.activeDecisions.push({ id: decision.id, remaining: decision.durationTicks * scale });
    }
    this.log("decision", tag, "Decision taken: " + decision.name);
  }

  private resolveEvents() {
    const queued: QueuedEvent[] = [...this.forcedEvents];
    this.forcedEvents = [];

    const globalSeen = new Set<string>();
    for (const tag of sortedTags(this.state.countries)) {
      for (const event of this.eventsOf(tag)) {
        if (event.scope === "global") {
          if (globalSeen.has(event.id)) continue;
          globalSeen.add(event.id);
          if (this.shouldFire(event, tag, true)) queued.push({ event, tag: null, moduleId: "" });
        } else if (this.shouldFire(event, tag, false)) {
          queued.push({ event, tag, moduleId: "" });
        }
      }
    }

    for (const item of queued) this.presentEvent(item);
  }

  private shouldFire(event: NarrativeEvent, tag: string, global: boolean): boolean {
    const fired = global ? this.state.firedGlobalEvents : this.state.countries[tag]?.firedEvents ?? [];
    if (event.fireOnce && fired.includes(event.id)) return false;
    const triggerOk = event.trigger ? this.evalCondition(event.trigger, tag) : true;
    const armedMap = global ? this.state.globalEventArmed : this.state.countries[tag]!.eventArmed;
    const wasArmed = armedMap[event.id] ?? false;
    armedMap[event.id] = triggerOk;

    if (event.isTriggeredOnly) return triggerOk && !wasArmed;
    if (!triggerOk) return false;
    const mtth = (event.mtthTicks ?? 1) * (this.state.visualNovel ? 6 : 1);
    if (mtth <= 0) return true;
    return this.rng.next() < 1 / mtth;
  }

  private presentEvent(item: QueuedEvent) {
    const event = item.event;
    const contextTag = item.tag ?? this.state.playerTag ?? sortedTags(this.state.countries)[0];
    if (!contextTag) return;
    const options = event.options.filter((o) => !o.available || this.evalCondition(o.available, contextTag));
    if (options.length === 0) return;

    const playerInvolved = this.state.playerTag !== null && (item.tag === null || item.tag === this.state.playerTag);
    if (playerInvolved) {
      if (this.state.pending.some((p) => p.kind === "event" && p.eventId === event.id && p.tag === item.tag)) return;
      this.state.pending.push({
        kind: "event",
        tag: item.tag,
        eventId: event.id,
        title: event.title,
        description: event.description,
        options: options.map((o) => ({ id: o.id, label: o.label, tooltip: o.tooltip })),
      });
      return;
    }

    const picked = this.rng.pickWeighted(options, (o: EventOption) => o.aiChance);
    if (!picked) return;
    this.applyEffects(picked.effects, contextTag);
    this.markEventFired(event, item.tag);
    this.log("event", item.tag, event.title + ": " + picked.label);
  }

  private markEventFired(event: NarrativeEvent, tag: string | null) {
    if (!event.fireOnce) return;
    if (event.scope === "global" || tag === null) {
      if (!this.state.firedGlobalEvents.includes(event.id)) this.state.firedGlobalEvents.push(event.id);
      return;
    }
    const country = this.state.countries[tag];
    if (country && !country.firedEvents.includes(event.id)) country.firedEvents.push(event.id);
  }

  private weightOf(weight: AiWeight, tag: string): number {
    let value = weight.base;
    for (const mod of weight.modifiers ?? []) {
      if (!this.evalCondition(mod.when, tag)) continue;
      if (mod.factor !== undefined) value *= mod.factor;
      if (mod.add !== undefined) value += mod.add;
    }
    return value;
  }

  evalCondition(condition: Condition, tag: string): boolean {
    if ("allOf" in condition) return condition.allOf.every((c) => this.evalCondition(c, tag));
    if ("anyOf" in condition) return condition.anyOf.some((c) => this.evalCondition(c, tag));
    if ("not" in condition) return !this.evalCondition(condition.not, tag);
    if ("hasFlag" in condition) {
      const country = this.state.countries[condition.tag ?? tag];
      return !!country?.flags.includes(condition.hasFlag);
    }
    if ("hasGlobalFlag" in condition) return this.state.globalFlags.includes(condition.hasGlobalFlag);
    if ("ideologyIs" in condition) {
      const country = this.state.countries[condition.tag ?? tag];
      return country?.ideology === condition.ideologyIs;
    }
    if ("varCompare" in condition) {
      const spec = condition.varCompare;
      const country = this.state.countries[spec.tag ?? tag];
      const value = country?.vars[spec.var] ?? 0;
      switch (spec.op) {
        case "<": return value < spec.value;
        case "<=": return value <= spec.value;
        case "==": return value === spec.value;
        case "!=": return value !== spec.value;
        case ">=": return value >= spec.value;
        case ">": return value > spec.value;
      }
    }
    if ("focusCompleted" in condition) {
      const country = this.state.countries[condition.tag ?? tag];
      return !!country?.completedFocuses.includes(condition.focusCompleted);
    }
    if ("dateAfter" in condition) return compareIso(this.state.date, condition.dateAfter) > 0;
    if ("dateBefore" in condition) return compareIso(this.state.date, condition.dateBefore) < 0;
    if ("atWarWith" in condition) {
      const self = condition.tag ?? tag;
      const other = condition.atWarWith;
      return this.state.wars.some((w) => warKey(w.a, w.b) === warKey(self, other));
    }
    if ("inFaction" in condition) {
      const country = this.state.countries[condition.tag ?? tag];
      return country?.factionId === condition.inFaction;
    }
    if ("controlsRegion" in condition) {
      const region = this.state.regions[condition.controlsRegion];
      return region?.ownerTag === (condition.tag ?? tag);
    }
    if ("randomChance" in condition) {
      const roll = this.previewRng ? this.previewRng.next() : this.rng.next();
      return roll < condition.randomChance;
    }
    return false;
  }

  applyEffects(effects: Effect[], tag: string) {
    for (const effect of effects) this.applyEffect(effect, tag);
  }

  private targetTag(effect: { tag?: string }, fallback: string): string {
    return effect.tag ?? fallback;
  }

  private applyEffect(effect: Effect, tag: string) {
    if ("setFlag" in effect) {
      const country = this.state.countries[this.targetTag(effect, tag)];
      if (country && !country.flags.includes(effect.setFlag)) country.flags.push(effect.setFlag);
      return;
    }
    if ("clearFlag" in effect) {
      const country = this.state.countries[this.targetTag(effect, tag)];
      if (country) country.flags = country.flags.filter((f) => f !== effect.clearFlag);
      return;
    }
    if ("setGlobalFlag" in effect) {
      if (!this.state.globalFlags.includes(effect.setGlobalFlag)) this.state.globalFlags.push(effect.setGlobalFlag);
      return;
    }
    if ("clearGlobalFlag" in effect) {
      this.state.globalFlags = this.state.globalFlags.filter((f) => f !== effect.clearGlobalFlag);
      return;
    }
    if ("setVar" in effect) {
      const spec = effect.setVar;
      const country = this.state.countries[spec.tag ?? tag];
      if (country) country.vars[spec.var] = spec.value;
      return;
    }
    if ("addVar" in effect) {
      const spec = effect.addVar;
      const country = this.state.countries[spec.tag ?? tag];
      if (country) country.vars[spec.var] = (country.vars[spec.var] ?? 0) + spec.value;
      return;
    }
    if ("setIdeology" in effect) {
      const country = this.state.countries[this.targetTag(effect, tag)];
      if (country && country.ideology !== effect.setIdeology) {
        country.ideology = effect.setIdeology;
        this.log("ideology", country.tag, country.name + " ideology becomes " + effect.setIdeology);
      }
      return;
    }
    if ("setLeader" in effect) {
      const country = this.state.countries[this.targetTag(effect, tag)];
      if (country && country.leader !== effect.setLeader) {
        country.leader = effect.setLeader;
        this.log("leader", country.tag, country.name + " leader becomes " + effect.setLeader);
      }
      return;
    }
    if ("completeFocus" in effect) {
      const target = this.targetTag(effect, tag);
      const focus = this.focusesOf(target).find((f) => f.id === effect.completeFocus) ?? this.focusIndex.get(effect.completeFocus);
      if (focus) this.completeFocus(target, focus, false);
      return;
    }
    if ("swapModule" in effect) {
      this.swapModule(this.targetTag(effect, tag), effect.swapModule);
      return;
    }
    if ("stackModule" in effect) {
      this.stackModule(this.targetTag(effect, tag), effect.stackModule);
      return;
    }
    if ("fireEvent" in effect) {
      const target = this.targetTag(effect, tag);
      const event = this.eventIndex.get(effect.fireEvent);
      if (!event) return;
      this.presentEvent({ event, tag: event.scope === "global" ? null : target, moduleId: "" });
      return;
    }
    if ("transferRegion" in effect) {
      const region = this.state.regions[effect.transferRegion.region];
      if (!region) return;
      const from = region.ownerTag;
      region.ownerTag = effect.transferRegion.to;
      this.log("territory", effect.transferRegion.to, region.name + " transferred from " + from + " to " + effect.transferRegion.to);
      return;
    }
    if ("createFaction" in effect) {
      const spec = effect.createFaction;
      const leader = spec.leader ?? tag;
      if (!this.state.factions[spec.id]) {
        this.state.factions[spec.id] = {
          id: spec.id,
          name: spec.name ?? spec.id,
          leaderTag: leader,
          memberTags: [],
        };
      }
      this.joinFaction(leader, spec.id);
      this.log("faction", leader, "Faction created: " + (spec.name ?? spec.id));
      return;
    }
    if ("joinFaction" in effect) {
      this.joinFaction(effect.joinFaction.tag ?? tag, effect.joinFaction.faction);
      return;
    }
    if ("leaveFaction" in effect) {
      const spec = effect.leaveFaction;
      const target = spec && typeof spec === "object" && spec.tag ? spec.tag : effect.tag ?? tag;
      this.leaveFaction(target);
      return;
    }
    if ("declareWar" in effect) {
      const self = effect.declareWar.tag ?? tag;
      const other = effect.declareWar.target;
      if (self === other) return;
      if (this.state.visualNovel) {
        convertDeclaredWar(this.state, self, other);
        return;
      }
      if (!this.state.wars.some((w) => warKey(w.a, w.b) === warKey(self, other))) {
        this.state.wars.push({ a: self, b: other });
        syncStoryWars(this.state);
        const story = this.state.storyWars?.active.find((w) => warKey(w.a, w.b) === warKey(self, other));
        this.log("war", self, story ? story.cause : self + " declares war on " + other);
      }
      return;
    }
    if ("makePeace" in effect) {
      const self = effect.makePeace.tag ?? tag;
      const other = effect.makePeace.target;
      const before = this.state.wars.length;
      this.state.wars = this.state.wars.filter((w) => warKey(w.a, w.b) !== warKey(self, other));
      if (this.state.wars.length !== before) {
        if (this.state.storyWars) syncStoryWars(this.state);
        else this.log("peace", self, self + " makes peace with " + other);
      }
      return;
    }
    if ("setOpinion" in effect) {
      const self = effect.setOpinion.tag ?? tag;
      const country = this.state.countries[self];
      if (country) country.opinions[effect.setOpinion.target] = effect.setOpinion.value;
      return;
    }
    if ("logChronicle" in effect) {
      this.log("note", tag, effect.logChronicle);
      return;
    }
    if ("randomList" in effect) {
      const picked = this.rng.pickWeighted(effect.randomList, (o) => o.weight);
      if (picked) this.applyEffects(picked.effects, tag);
    }
  }

  private swapModule(tag: string, moduleId: string) {
    const country = this.state.countries[tag];
    const next = this.modules.get(moduleId);
    if (!country || !next) return;
    if (next.replacesModuleId && country.moduleIds.includes(next.replacesModuleId)) {
      country.moduleIds = country.moduleIds.map((id) => (id === next.replacesModuleId ? moduleId : id));
    } else {
      country.moduleIds = [moduleId];
    }
    if (country.activeFocus && !this.focusesOf(tag).some((f) => f.id === country.activeFocus?.id)) {
      country.activeFocus = null;
    }
    this.applyModuleStart(country, next);
    this.log("module", tag, tag + " swaps to module " + moduleId);
  }

  private stackModule(tag: string, moduleId: string) {
    const country = this.state.countries[tag];
    const next = this.modules.get(moduleId);
    if (!country || !next) return;
    if (next.stackable === false) return;
    if (!country.moduleIds.includes(moduleId)) country.moduleIds.push(moduleId);
    this.applyModuleStart(country, next);
    this.log("module", tag, tag + " stacks module " + moduleId);
  }

  private applyModuleStart(country: CountryState, mod: CountryModule) {
    for (const flag of mod.startingFlags) {
      if (!country.flags.includes(flag)) country.flags.push(flag);
    }
    for (const [key, value] of Object.entries(mod.startingVars)) {
      if (country.vars[key] === undefined) country.vars[key] = value;
    }
  }

  private joinFaction(tag: string, factionId: string) {
    const country = this.state.countries[tag];
    const faction = this.state.factions[factionId];
    if (!country || !faction) return;
    if (country.factionId && country.factionId !== factionId) this.leaveFaction(tag);
    country.factionId = factionId;
    if (!faction.memberTags.includes(tag)) faction.memberTags.push(tag);
    this.log("faction", tag, tag + " joins faction " + faction.name);
  }

  private leaveFaction(tag: string) {
    const country = this.state.countries[tag];
    if (!country?.factionId) return;
    const faction = this.state.factions[country.factionId];
    if (faction) faction.memberTags = faction.memberTags.filter((m) => m !== tag);
    this.log("faction", tag, tag + " leaves faction " + (faction?.name ?? country.factionId));
    country.factionId = null;
  }

  private log(kind: ChronicleKind, tag: string | null, text: string, importance?: "major" | "routine") {
    this.state.chronicle.push({
      tick: this.state.tick,
      date: this.state.date,
      kind,
      tag,
      text,
      importance: importance ?? (kind === "decision" ? "routine" : "major"),
    });
  }
}
