import worldData from "../data/visualNovelWorld.json";
import textData from "../data/visualNovelText.json";
import type { FocusNode } from "../schema/types";
import { ideologyLabel } from "../ui/ideologies";
import type { ChronicleKind, CountryState, WorldState } from "./state";
import type {
  BackedConflict, Backer, CivilFaction, DrawEntrant, DrawResult, Family,
  NovelOption, NovelPrompt, ResolutionType, VisualNovelState,
} from "./visualNovelTypes";

export const MAX_CONFLICT_DAYS = 730;
export const MIN_CONFLICT_DAYS = 180;
export const AREAS: Record<string, string> = worldData.areas;

type Vars = Record<string, string | number>;
const texts: Record<string, { kind: string; title: string; text: string }> = textData;

export function narrative(key: string, vars: Vars): { kind: string; title: string; text: string } {
  const t = texts[key];
  if (!t) throw new Error("Unknown narrative template: " + key);
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (all, k: string) => k in vars ? String(vars[k]) : all);
  return { kind: t.kind, title: fill(t.title), text: fill(t.text) };
}

const FAMILY: Record<string, Family> = {
  liberal_democracy: "democratic", reformist_left: "democratic", canzuk: "democratic",
  lusophone_pact: "democratic", atlantic_green: "democratic", green_technocracy: "democratic",
  fifth_empire: "imperialist", monarchism: "imperialist", neo_bonapartism: "imperialist", imperialism: "imperialist",
  eco_socialism: "revolutionary", neo_maoism: "revolutionary", neo_maoist: "revolutionary",
  syndicalism: "revolutionary", communism: "revolutionary", party_state: "revolutionary",
  national_populism: "nationalist", authoritarian_nationalism: "nationalist", intermarium: "nationalist",
  emergency_junta: "nationalist", fascism: "imperialist",
  kleptocracy: "extractive",
  technocracy: "technocratic", mesoamerican_technate: "technocratic", trade_confederation: "technocratic",
  new_burgundy: "neutral", neutral: "neutral", neo_venetian: "neutral",
};

export function familyOf(ideology: string): Family {
  if (FAMILY[ideology]) return FAMILY[ideology]!;
  const s = ideology.toLowerCase();
  if (/imper|monarch|fasc|empire/.test(s)) return "imperialist";
  if (/commun|social|syndic|revolution|mao/.test(s)) return "revolutionary";
  if (/democ|liberal|republic/.test(s)) return "democratic";
  if (/nation|authorit|junta|milit/.test(s)) return "nationalist";
  if (/tech|corpor/.test(s)) return "technocratic";
  return "neutral";
}

export const FAMILY_INFO: Record<Family, { label: string; ideology: string; suffix: string; bloc: string; blocId: string; color: string; intent: string }> = {
  democratic: { label: "Democratic", ideology: "liberal_democracy", suffix: "Democratic Union", bloc: "League of Civic Republics", blocId: "civic_league", color: "#4f8fd6", intent: "likely to allow local elections" },
  imperialist: { label: "Imperialist", ideology: "monarchism", suffix: "Restoration Front", bloc: "Imperial Concord", blocId: "imperial_concord", color: "#9b6bb5", intent: "likely to annex the country or install a puppet" },
  revolutionary: { label: "Revolutionary", ideology: "neo_maoism", suffix: "People's Front", bloc: "Red International", blocId: "red_international", color: "#c4453c", intent: "likely to spread its revolution" },
  nationalist: { label: "Nationalist", ideology: "national_populism", suffix: "National Front", bloc: "Revivalist Axis", blocId: "revivalist_axis", color: "#c47a3a", intent: "likely to seek control through a loyal government" },
  extractive: { label: "Extractive", ideology: "kleptocracy", suffix: "Development Syndicate", bloc: "Kleptocratic Axis", blocId: "kleptocratic_axis", color: "#a5853f", intent: "likely to demand commercial concessions" },
  technocratic: { label: "Technocratic", ideology: "technocracy", suffix: "Planning Council", bloc: "Charter of Technates", blocId: "technate_charter", color: "#5aa7b8", intent: "likely to establish a protected, planned administration" },
  neutral: { label: "Neutral", ideology: "new_burgundy", suffix: "Neutrality Council", bloc: "New Burgundy Alliance", blocId: "new_burgundy", color: "#8b9bb0", intent: "likely to support an independent neutral government" },
};

const dayOf = (s: WorldState) => s.tick * (s.tickUnit === "week" ? 7 : 1);
const unitOf = (s: WorldState) => s.tickUnit === "week" ? 7 : 1;
const nm = (s: WorldState, tag: string | null | undefined) => tag ? (s.countries[tag]?.name ?? tag) : "local forces";
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

function rnd(v: VisualNovelState): number {
  v.rngState = (v.rngState + 0x6d2b79f5) >>> 0;
  let t = v.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function weighted<T>(v: VisualNovelState, items: T[], weight: (item: T) => number): T | null {
  const total = items.reduce((n, item) => n + Math.max(0, weight(item)), 0);
  if (!items.length || total <= 0) return null;
  let roll = rnd(v) * total;
  for (const item of items) {
    roll -= Math.max(0, weight(item));
    if (roll < 0) return item;
  }
  return items[items.length - 1] ?? null;
}

function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

function durationText(days: number): string {
  const months = Math.max(1, Math.round(days / 30.4));
  return months === 1 ? "one month of fighting" : months + " months of fighting";
}

function change(c: CountryState, key: string, delta: number) {
  c.vars[key] = clamp((c.vars[key] ?? 50) + delta);
}

function opinion(s: WorldState, a: string, b: string, value: number, absolute = false) {
  const c = s.countries[a];
  if (!c || !s.countries[b] || a === b) return;
  c.opinions[b] = clamp(absolute ? value : (c.opinions[b] ?? 0) + value, -100, 100);
}

function log(s: WorldState, kind: ChronicleKind, tag: string | null, text: string, importance: "major" | "routine" = "major") {
  s.chronicle.push({ tick: s.tick, date: s.date, kind, tag: tag && s.countries[tag] ? tag : null, text, importance });
}

function news(s: WorldState, content: { kind: string; title: string; text: string }, tag: string | null, kind: ChronicleKind = "event", conflictId?: string) {
  const v = s.visualNovel!;
  v.sequence += 1;
  v.news.push({ id: v.sequence, day: dayOf(s), date: s.date, kind: content.kind, tag, title: content.title, text: content.text, ...(conflictId ? { conflictId } : {}) });
  if (v.news.length > 40) v.news.splice(0, v.news.length - 40);
  log(s, kind, tag, content.title + ". " + content.text.replace(/\n+/g, " "));
}

function tension(v: VisualNovelState, delta: number) {
  v.tension = Math.round(clamp(v.tension + delta) * 10) / 10;
}

export function compatible(a: Family, b: Family): boolean {
  if (a === b) return true;
  const pairs = [
    ["imperialist", "nationalist"], ["extractive", "nationalist"], ["extractive", "imperialist"],
    ["democratic", "technocratic"], ["technocratic", "neutral"],
  ];
  return pairs.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

export function activeConflicts(s: WorldState): BackedConflict[] {
  return s.visualNovel?.conflicts.filter((c) => !c.resolution) ?? [];
}

function independent(s: WorldState, tag: string): boolean {
  return s.visualNovel?.dependencies[tag]?.type !== "annexed";
}

/** A power base is real when it reaches this strength. */
export const REAL_POWER_BASE = 3;
const INFLUENCE_CAP = 12;

/**
 * A country may back a war when it holds a real power base in that area.
 * Countries of the area itself keep a regional stake from a smaller base.
 */
export function hasPowerBase(s: WorldState, backer: string, area: string): boolean {
  const v = s.visualNovel;
  const base = v?.areas[area]?.[backer];
  if (!v || !base) return false;
  const regional = (v.countryAreas[backer] ?? "other") === area;
  return base.value >= (regional ? 2 : REAL_POWER_BASE);
}

export function eligibleBackers(s: WorldState, tag: string): string[] {
  const v = s.visualNovel;
  if (!v) return [];
  const area = v.countryAreas[tag] ?? "other";
  return Object.keys(v.areas[area] ?? {}).sort().filter((b) =>
    b !== tag && !!s.countries[b] && hasPowerBase(s, b, area) && independent(s, b));
}

/** Historical presence a power base slowly returns to. */
function rootedOf(s: WorldState, area: string, tag: string, base: { value: number; rooted?: number }): number {
  if (base.rooted !== undefined) return base.rooted;
  const initial = (worldData.bases as Record<string, Record<string, (string | number)[]>>)[area]?.[tag];
  if (initial && s.countries[tag]) return Number(initial[0]);
  const v = s.visualNovel!;
  if ((v.countryAreas[tag] ?? "other") === area) return v.lightweight.includes(tag) ? 2 : 3;
  return 0;
}

function changeBase(s: WorldState, area: string, tag: string, delta: number, reason: string): void {
  const v = s.visualNovel!;
  v.areas[area] ??= {};
  const base = v.areas[area]![tag];
  if (base) {
    base.rooted ??= rootedOf(s, area, tag, base);
    base.value = Math.max(0, Math.min(INFLUENCE_CAP, base.value + delta));
  } else if (delta > 0) {
    v.areas[area]![tag] = { value: Math.min(INFLUENCE_CAP, delta), reason, rooted: 0 };
  }
}

/**
 * Every half year, influence drifts back toward its historical level: gains won by
 * diplomacy or victory fade, and a power base damaged by defeat slowly recovers.
 */
function driftInfluence(s: WorldState): void {
  const v = s.visualNovel!;
  for (const [area, bases] of Object.entries(v.areas)) {
    for (const tag of Object.keys(bases).sort()) {
      const base = bases[tag]!;
      base.rooted ??= rootedOf(s, area, tag, base);
      if (base.value > base.rooted) base.value -= 1;
      else if (base.value < base.rooted) base.value += 1;
      if (base.value <= 0 && base.rooted <= 0) delete bases[tag];
    }
  }
}

export function enableVisualNovel(s: WorldState): void {
  if (s.visualNovel) return;
  const day = dayOf(s);

  // Opting in from an older game settles any wars already in progress.
  for (const w of s.wars) {
    log(s, "peace", w.a, nm(s, w.a) + " and " + nm(s, w.b) + " accepted mediation as a new chapter of the world's story began.");
  }
  s.wars = [];
  if (s.storyChoices?.current) {
    const oldId = s.storyChoices.current.eventId;
    s.pending = s.pending.filter((p) => !(p.kind === "event" && p.eventId === oldId));
  }
  delete s.storyChoices;
  delete s.storyWars;

  const v: VisualNovelState = {
    version: 1,
    rngState: (s.seed ^ 0x7f4a7c15 ^ s.tick) >>> 0,
    enabledDay: day,
    tension: 10,
    phase: "struggles",
    areas: {},
    countryAreas: {},
    lightweight: [],
    conflicts: [],
    nextConflictDay: day + 21,
    queuedCollapses: [],
    lastConflict: {},
    dependencies: {},
    blocs: {},
    blocJoined: {},
    blocChanges: 0,
    extraFocuses: {},
    chapters: {},
    knownIdeologies: {},
    prompts: [],
    news: [],
    nextNewsDay: day,
    nextStoryDay: day + 45,
    storyCount: 0,
    lastTemplates: [],
    foreignChanges: [],
    cooldowns: {},
    final: null,
    sequence: 0,
  };
  s.visualNovel = v;

  const defaultWorld = s.countries.USA && s.countries.PRT || Object.keys(s.countries).some((t) => t in worldData.countryAreas);
  if (defaultWorld) {
    for (const a of worldData.added) {
      if (s.countries[a.tag]) continue;
      s.countries[a.tag] = {
        tag: a.tag, name: a.name, color: a.color, ideology: a.ideology,
        leader: "Government of " + a.name, flags: [], vars: { stability: 38, political_power: 30, tension: 40 },
        moduleIds: [], completedFocuses: [], bypassedFocuses: [], activeFocus: null,
        activeDecisions: [], decisionCooldowns: {}, firedEvents: [], eventArmed: {}, opinions: {}, factionId: null,
      };
      if (!s.regions[a.tag]) s.regions[a.tag] = { id: a.tag, name: a.name, ownerTag: a.tag, coreTags: [a.tag] };
      v.lightweight.push(a.tag);
    }
  }

  for (const tag of Object.keys(s.countries).sort()) {
    v.countryAreas[tag] = (worldData.countryAreas as Record<string, string>)[tag] ?? "other";
    v.knownIdeologies[tag] = s.countries[tag]!.ideology;
  }
  for (const [area, bases] of Object.entries(worldData.bases)) {
    v.areas[area] = {};
    for (const [tag, base] of Object.entries(bases as Record<string, (string | number)[]>)) {
      if (s.countries[tag]) v.areas[area]![tag] = { value: Number(base[0]), reason: String(base[1]), rooted: Number(base[0]) };
    }
  }
  for (const tag of Object.keys(s.countries).sort()) {
    const area = v.countryAreas[tag]!;
    v.areas[area] ??= {};
    if (!v.areas[area]![tag]) {
      const light = v.lightweight.includes(tag);
      v.areas[area]![tag] = area === "other"
        ? { value: 2, reason: "Shared interests in a custom scenario", rooted: 2 }
        : { value: light ? 2 : 3, reason: "Neighboring country in " + (AREAS[area] ?? "the region"), rooted: light ? 2 : 3 };
    }
  }

  for (const f of Object.values(s.factions)) {
    const leader = s.countries[f.leaderTag];
    const known: Record<string, Family> = {
      atlantic_green: "democratic", revivalist_axis: "nationalist", red_international: "revolutionary",
      kleptocratic_axis: "extractive", new_burgundy: "neutral",
    };
    v.blocs[f.id] = { family: known[f.id] ?? (leader ? familyOf(leader.ideology) : "custom"), color: FAMILY_INFO[known[f.id] ?? "neutral"].color };
    if (f.id === "atlantic_green") v.blocs[f.id]!.color = "#2f9e6b";
    for (const m of f.memberTags) v.blocJoined[m] = day;
  }

  if (day > 0) {
    for (const c of Object.values(s.countries)) {
      if (c.activeFocus) c.activeFocus.remaining = scaledFocusDuration(s, c.activeFocus.remaining);
    }
    news(s, { kind: "news", title: "A new chapter begins", text: "The world now follows the course of its competing movements. Earlier wars have ended through mediation, and future conflicts will be decided among local factions and their foreign backers." }, null, "note");
  }
}

/** Stretch authored module durations to a multi-year pace. */
export function scaledFocusDuration(s: WorldState, duration: number): number {
  if (!s.visualNovel || duration <= 0) return duration;
  return Math.max(1, Math.round(duration * 12));
}

function leaveBloc(s: WorldState, tag: string) {
  const c = s.countries[tag];
  if (!c?.factionId) return;
  const f = s.factions[c.factionId];
  if (f) {
    f.memberTags = f.memberTags.filter((m) => m !== tag);
    if (f.leaderTag === tag && f.memberTags.length) {
      // Prefer the strongest member whose politics match the bloc's character.
      const v0 = s.visualNovel!;
      const want = v0.blocs[f.id]?.family;
      const fitting = f.memberTags.filter((m) => s.countries[m] && want && familyOf(s.countries[m]!.ideology) === want);
      const pool = fitting.length ? fitting : f.memberTags;
      const next = [...pool].sort((a, b) => power(s, b) - power(s, a) || a.localeCompare(b))[0]!;
      f.leaderTag = next;
      const v = s.visualNovel!;
      if (v.blocs[f.id]) v.blocs[f.id]!.family = familyOf(s.countries[next]!.ideology);
    }
  }
  c.factionId = null;
}

function joinBloc(s: WorldState, tag: string, id: string) {
  const c = s.countries[tag];
  const f = s.factions[id];
  if (!c || !f || c.factionId === id) return;
  leaveBloc(s, tag);
  c.factionId = id;
  if (!f.memberTags.includes(tag)) f.memberTags.push(tag);
  if (!s.countries[f.leaderTag] || f.memberTags.length === 1) f.leaderTag = tag;
  const v = s.visualNovel!;
  v.blocJoined[tag] = dayOf(s);
  v.blocChanges += 1;
}

export function power(s: WorldState, tag: string): number {
  const v = s.visualNovel;
  if (!v) return 1;
  let p = v.lightweight.includes(tag) ? 1 : 2;
  if (["USA", "CHN", "RUS"].includes(tag)) p += 3;
  for (const bases of Object.values(v.areas)) p += (bases[tag]?.value ?? 0) * 0.15;
  for (const d of Object.values(v.dependencies)) if (d.overlord === tag) p += d.type === "aligned" ? 0.5 : 1;
  return Math.round(p * 10) / 10;
}

function factionName(s: WorldState, tag: string, family: Family): string {
  const custom = (worldData.factions as Record<string, Record<string, string>>)[tag]?.[family];
  return custom ?? nm(s, tag) + " " + FAMILY_INFO[family].suffix;
}

function makeFactions(s: WorldState, tag: string, eligible: string[]): CivilFaction[] {
  const v = s.visualNovel!;
  const c = s.countries[tag]!;
  const area = v.countryAreas[tag] ?? "other";
  const chosen: { family: Family; ideology: string }[] = [];
  const add = (family: Family, ideology: string) => {
    if (chosen.length >= 3) return;
    if (chosen.some((x) => x.family === family || factionName(s, tag, x.family) === factionName(s, tag, family))) return;
    chosen.push({ family, ideology });
  };

  // Rank the political programs that outside powers and local society bring to the struggle.
  const groups = new Map<Family, { weight: number; ideology: string }>();
  for (const b of eligible) {
    const bc = s.countries[b]!;
    const fam = familyOf(bc.ideology);
    const w = (v.areas[area]?.[b]?.value ?? 1) * (0.65 + rnd(v) * 0.7);
    const old = groups.get(fam);
    if (old) old.weight += w;
    else groups.set(fam, { weight: w, ideology: bc.ideology });
  }
  const ranked = [...groups.entries()].sort((a, b) => b[1].weight - a[1].weight || a[0].localeCompare(b[0]));
  const own = familyOf(c.ideology);
  add(own === "nationalist" && c.ideology === "emergency_junta" ? "democratic" : own,
      c.ideology === "emergency_junta" ? "liberal_democracy" : c.ideology);
  for (const [fam, g] of ranked) add(fam, g.ideology);
  for (const fam of ["democratic", "revolutionary", "nationalist", "neutral"] as Family[]) add(fam, FAMILY_INFO[fam].ideology);

  return chosen.map((x, i) => ({
    id: "f" + i,
    name: factionName(s, tag, x.family),
    family: x.family,
    ideology: x.ideology,
    localSupport: 2 + Math.floor(rnd(v) * 4),
  }));
}

export function preferredFaction(s: WorldState, conflict: BackedConflict, backer: string): CivilFaction {
  const c = s.countries[backer]!;
  const fam = familyOf(c.ideology);
  const score = (f: CivilFaction) =>
    (f.ideology === c.ideology ? 4 : 0) + (f.family === fam ? 5 : compatible(f.family, fam) ? 2 : 0) + f.localSupport * 0.1;
  return [...conflict.factions].sort((a, b) => score(b) - score(a))[0]!;
}

function backerWeight(s: WorldState, conflict: BackedConflict, tag: string, factionId: string): number {
  const v = s.visualNovel!;
  const base = v.areas[conflict.area]?.[tag]?.value ?? 0;
  const c = s.countries[tag]!;
  const f = conflict.factions.find((x) => x.id === factionId);
  let w = base * 2;
  if (f && f.family === familyOf(c.ideology)) w += 2;
  if (["USA", "CHN"].includes(tag)) w += 2;
  if (activeConflicts(s).some((x) => x.tag === tag)) w *= 0.5;
  return Math.max(1, Math.round(w));
}

export function entrantsOf(conflict: BackedConflict): DrawEntrant[] {
  const out: DrawEntrant[] = [];
  for (const f of conflict.factions) {
    const backers = conflict.backers.filter((b) => b.factionId === f.id);
    if (backers.length === 0) {
      out.push({ id: "local:" + f.id, label: f.name, factionId: f.id, backer: null, weight: f.localSupport + 2, detail: "Local movement without a foreign backer" });
    } else {
      for (const b of backers) {
        out.push({ id: "backer:" + b.tag, label: b.tag, factionId: f.id, backer: b.tag, weight: b.weight, detail: b.reason + (b.reinforced ? "; reinforced" : "") });
      }
    }
  }
  // A local coalition always retains a small chance, even when foreign powers dominate.
  if (conflict.backers.length > 0) {
    const strongest = [...conflict.factions].sort((a, b) => b.localSupport - a.localSupport)[0];
    if (strongest && conflict.backers.some((b) => b.factionId === strongest.id)) {
      out.push({ id: "local:" + strongest.id, label: strongest.name, factionId: strongest.id, backer: null, weight: strongest.localSupport, detail: "Independent local supporters" });
    }
  }
  return out;
}

function draw(v: VisualNovelState, entrants: DrawEntrant[]): DrawResult {
  const total = entrants.reduce((n, e) => n + e.weight, 0);
  const roll = Math.floor(rnd(v) * total);
  let cursor = 0;
  let winner = entrants[entrants.length - 1]!;
  for (const e of entrants) {
    cursor += e.weight;
    if (roll < cursor) { winner = e; break; }
  }
  return { roll: roll + 1, total, winnerId: winner.id, entrants: entrants.map((e) => ({ ...e })) };
}

function prompt(s: WorldState, p: Omit<NovelPrompt, "eventId" | "tag"> & { title: string; text?: string }): void {
  const v = s.visualNovel!;
  if (!s.playerTag || !s.countries[s.playerTag]) return;
  v.sequence += 1;
  const { text, ...rest } = p;
  const eventId = "vn:" + v.sequence;
  v.prompts.push({ ...rest, eventId, tag: s.playerTag });
  s.pending.push({
    kind: "event", tag: s.playerTag, eventId, title: p.title, description: text ?? "",
    options: p.options.map((o) => ({ id: o.id, label: o.label, tooltip: o.description })),
  });
}

const opt = (id: string, label: string, description: string, action = id, value?: string): NovelOption =>
  ({ id, label, description, action, ...(value !== undefined ? { value } : {}) });

export function startConflict(s: WorldState, tag: string, kind: "collapse" | "crisis", cause?: string): BackedConflict | null {
  const v = s.visualNovel;
  if (!v || !s.countries[tag]) return null;
  if (v.conflicts.some((c) => c.tag === tag && !c.resolution)) return null;
  const day = dayOf(s);
  const c = s.countries[tag]!;
  v.countryAreas[tag] ??= "other";
  const area = v.countryAreas[tag]!;
  v.areas[area] ??= {};
  const eligible = eligibleBackers(s, tag);
  v.sequence += 1;
  const added = worldData.added.find((a) => a.tag === tag);
  const conflict: BackedConflict = {
    id: "c" + v.sequence, tag, area, kind, startDay: day, startDate: s.date,
    deadlineDay: day + MAX_CONFLICT_DAYS,
    cause: cause ?? (added?.crisis ?? "Political rivals in " + c.name + " have failed to resolve a deepening struggle over the country's future."),
    factions: makeFactions(s, tag, eligible), backers: [], abstained: [], eligible,
    resolution: null, followUpDay: 0, followUp: null,
  };

  for (const b of eligible) {
    if (b === s.playerTag) continue;
    const bc = s.countries[b]!;
    const f = preferredFaction(s, conflict, b);
    const neutral = familyOf(bc.ideology) === "neutral";
    // Neutral powers sometimes confine themselves to humanitarian mediation.
    if ((neutral && rnd(v) < 0.5) || !independent(s, b)) {
      conflict.abstained.push(b);
      continue;
    }
    conflict.backers.push({ tag: b, factionId: f.id, weight: backerWeight(s, conflict, b, f.id), reason: v.areas[area]![b]!.reason });
  }
  v.conflicts.push(conflict);
  v.lastConflict[tag] = day;
  tension(v, kind === "collapse" ? 5 : 4);
  change(c, "stability", -10);

  const support = conflict.backers.length
    ? list(conflict.backers.map((b) => nm(s, b.tag))) + (conflict.backers.length === 1 ? " has" : " have") + " sent backing to rival movements."
    : "Foreign governments are still deciding whether to intervene.";
  const content = narrative(kind, { country: c.name, cause: conflict.cause, factions: list(conflict.factions.map((f) => "the " + f.name)), support });

  const player = s.playerTag;
  if (player && eligible.includes(player)) {
    const preferred = preferredFaction(s, conflict, player);
    const options = conflict.factions.map((f) => opt(
      "back:" + f.id,
      "Back the " + f.name,
      ideologyLabel(f.ideology) + ". " + (f.id === preferred.id ? "Closest to your government. " : "") +
        "Your entry has weight " + backerWeight(s, conflict, player, f.id) + ".",
      "back", f.id,
    ));
    options.push(opt("out", "Stay out", "Your country gains stability and avoids making enemies in this war.", "abstain"));
    prompt(s, {
      kind: "back", title: content.title, conflictId: conflict.id, options,
      text: content.text + "\n\n" + nm(s, player) + " has influence in " + (AREAS[area] ?? "this region") + ": " +
        (v.areas[area]?.[player]?.reason ?? "regional ties").toLowerCase() + ". The foreign secretary asks which movement, if any, should receive your support.",
    });
    v.sequence += 1;
    v.news.push({ id: v.sequence, day, date: s.date, kind: content.kind, tag, title: content.title, text: content.text, conflictId: conflict.id });
    if (v.news.length > 40) v.news.shift();
    log(s, "war", tag, content.title + ". " + conflict.cause);
  } else if (player === tag) {
    prompt(s, {
      kind: "civil", title: content.title, conflictId: conflict.id,
      text: content.text + "\n\nYou must decide how your divided government will face the struggle.",
      options: [
        ...conflict.factions.map((f) => opt("civil:" + f.id, "Throw your support behind the " + f.name,
          ideologyLabel(f.ideology) + ". Increase this faction's support in the final draw.", "civil", f.id)),
        opt("civil:none", "Protect civilians", "Gain stability without favoring a faction.", "civil_none"),
      ],
    });
    log(s, "war", tag, content.title + ". " + conflict.cause);
  } else {
    news(s, content, tag, "war", conflict.id);
  }
  return conflict;
}

function resolutionType(s: WorldState, conflict: BackedConflict, backer: string | null): ResolutionType {
  const v = s.visualNovel!;
  if (!backer) return "local";
  const b = s.countries[backer]!;
  const fam = familyOf(b.ideology);
  const r = rnd(v);
  const major = ["USA", "CHN", "RUS"].includes(conflict.tag);
  switch (fam) {
    case "imperialist": return r < 0.55 ? (major ? "puppet" : "annexation") : r < 0.9 ? "puppet" : "local";
    case "nationalist": return r < 0.25 ? (major ? "puppet" : "annexation") : r < 0.8 ? "puppet" : "protectorate";
    case "democratic": return r < 0.88 ? "elections" : "protectorate";
    case "revolutionary": return r < 0.82 ? "revolution" : "puppet";
    case "extractive": return r < 0.75 ? "concessions" : "puppet";
    case "technocratic": return r < 0.6 ? "protectorate" : "elections";
    case "neutral": return r < 0.8 ? "neutral" : "elections";
  }
}

function homeRegion(s: WorldState, tag: string) {
  return s.regions[tag] ?? Object.values(s.regions).find((r) => r.coreTags.includes(tag));
}

function release(s: WorldState, tag: string) {
  const v = s.visualNovel!;
  const dep = v.dependencies[tag];
  if (dep?.type === "annexed") {
    const region = homeRegion(s, tag);
    if (region && region.ownerTag === dep.overlord) region.ownerTag = tag;
  }
  delete v.dependencies[tag];
}

function wouldCycle(s: WorldState, subject: string, overlord: string): boolean {
  let cur: string | undefined = overlord;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    if (cur === subject) return true;
    seen.add(cur);
    cur = s.visualNovel?.dependencies[cur]?.overlord;
  }
  return false;
}

function makeFocus(id: string, name: string, description: string, icon: string, x: number, y: number,
  durationTicks: number, prereqs: string[][], effects: FocusNode["effects"], exclusive?: string[]): FocusNode {
  return { id, name, description, icon, x, y, durationTicks, prereqs, effects, aiWeight: { base: 10 },
    ...(exclusive ? { mutuallyExclusive: exclusive } : {}) };
}

/** Give a country a new short chapter of focuses, stored in the saved world. */
export function createChapter(s: WorldState, tag: string, basis?: { faction: string; backer: string | null; type: ResolutionType }): void {
  const v = s.visualNovel!;
  const c = s.countries[tag];
  if (!c) return;
  const n = (v.chapters[tag] ?? 0) + 1;
  v.chapters[tag] = n;
  const prefix = "vn_" + tag.toLowerCase() + "_" + n + "_";
  const fam = familyOf(c.ideology);
  const unit = unitOf(s);
  const dur = (days: number) => Math.max(1, Math.round(days / unit));
  const backer = basis?.backer && s.countries[basis.backer] ? basis.backer : null;
  const first = backer ? "Settle accounts with " + nm(s, backer) : basis ? "Rebuild " + c.name : chapterOpening(fam, n);
  const opening = basis
    ? basis.faction + " now governs " + c.name + ". " + (backer
      ? "Its leaders must turn the support of " + nm(s, backer) + " into a lasting government."
      : "Its leaders must prove that a movement born in war can govern in peace.")
    : "The government of " + c.name + " opens a new chapter under " + ideologyLabel(c.ideology) + ", deciding what to preserve and what to change.";

  const domestic: FocusNode["effects"] = [
    { addVar: { var: "stability", value: 6 } },
    ...(backer ? [{ setOpinion: { target: backer, value: 70 } } as const] : []),
  ];
  const leanName = backer ? "Deepen ties with " + nm(s, backer) : fam === "democratic" ? "Renew the public mandate" :
    fam === "revolutionary" ? "Organize the popular councils" : fam === "imperialist" ? "Proclaim a wider destiny" :
    fam === "neutral" ? "Fortify armed neutrality" : "Centralize national authority";
  const independentName = backer ? "Assert a national course" : "Build bridges with rivals";
  const abroad = fam === "imperialist" || fam === "nationalist" ? "Extend influence abroad" :
    fam === "democratic" ? "Sponsor civic partnerships" : fam === "revolutionary" ? "Carry the movement abroad" :
    fam === "extractive" ? "Expand commercial networks" : "Send envoys to the world";

  const a = prefix + "a", b = prefix + "b", cc = prefix + "c", d = prefix + "d";
  v.extraFocuses[tag] = [
    makeFocus(a, first, opening, basis ? "🕊️" : "📜", 1, 0, dur(120), [], domestic as FocusNode["effects"]),
    makeFocus(b, leanName, backer
      ? "Accept a long partnership with " + nm(s, backer) + " in exchange for security and investment."
      : "Commit fully to " + ideologyLabel(c.ideology) + " and give its supporters the institutions they demand.",
      "🤝", 0, 1, dur(150), [[a]], [{ setFlag: prefix + "committed" }, { addVar: { var: "political_power", value: 8 } }], [cc]),
    makeFocus(cc, independentName, backer
      ? "Reduce dependence on " + nm(s, backer) + " and give local institutions the final say."
      : "Reach beyond the government's own supporters and lower tensions at home and abroad.",
      "🌿", 2, 1, dur(150), [[a]], [{ setFlag: prefix + "independent" }, { addVar: { var: "stability", value: 5 } }], [b]),
    makeFocus(d, abroad, "Use the stronger position of " + c.name + " to build a power base in another part of the world.",
      "🌍", 1, 2, dur(150), [[b, cc]], [{ setFlag: prefix + "abroad" }]),
  ];
  if (basis) c.activeFocus = null;
}

function chapterOpening(fam: Family, n: number): string {
  const options: Record<Family, string[]> = {
    democratic: ["A new civic settlement", "Renew public trust", "The convention of provinces"],
    imperialist: ["Restore national grandeur", "The imperial development plan", "Rally the outer provinces"],
    revolutionary: ["Consolidate the movement", "A new generation of councils", "The second social program"],
    nationalist: ["Defend national traditions", "Rebuild national industry", "One country, one direction"],
    extractive: ["Secure the patronage networks", "Reopen the private markets", "A bargain among elites"],
    technocratic: ["The national planning survey", "Modernize the administration", "Connect the provinces"],
    neutral: ["Guard the neutral settlement", "Prepare for a troubled decade", "Mediate at home"],
  };
  const arr = options[fam];
  return arr[(n - 1) % arr.length]!;
}

function expandInfluence(s: WorldState, tag: string, preferredArea?: string, amount = 2): string {
  const v = s.visualNovel!;
  const home = v.countryAreas[tag] ?? "other";
  let area = preferredArea;
  if (!area) {
    const candidates = [...((worldData.adjacent as Record<string, string[]>)[home] ?? []), home]
      .filter((a) => v.areas[a]);
    const lacking = candidates.filter((a) => !(v.areas[a]?.[tag]));
    area = weighted(v, lacking.length ? lacking : candidates, () => 1) ?? home;
  }
  changeBase(s, area, tag, amount, "Influence gained through earlier successes and diplomacy");
  return area;
}

export function onNovelFocusComplete(s: WorldState, tag: string, focus: FocusNode): void {
  const v = s.visualNovel;
  if (!v) return;
  const c = s.countries[tag]!;
  if (focus.id.startsWith("vn_" + tag.toLowerCase() + "_")) {
    const n = v.chapters[tag];
    if (focus.id.endsWith("_b")) {
      const dep = v.dependencies[tag];
      if (dep) { opinion(s, tag, dep.overlord, 10); opinion(s, dep.overlord, tag, 10); }
      expandInfluence(s, tag, v.countryAreas[tag], 1);
    } else if (focus.id.endsWith("_c")) {
      const dep = v.dependencies[tag];
      if (dep && dep.type !== "annexed") {
        if (dep.type === "puppet") {
          v.dependencies[tag] = { overlord: dep.overlord, type: "aligned" };
          news(s, { kind: "news", title: c.name + " wins greater independence", text: c.name + " has renegotiated its relationship with " + nm(s, dep.overlord) + ". It remains a friend, but no longer takes orders from its former protector." }, tag, "note");
        } else delete v.dependencies[tag];
        opinion(s, dep.overlord, tag, -15);
      } else if (!dep) {
        tension(v, -1);
      }
    } else if (focus.id.endsWith("_d") && n) {
      const area = expandInfluence(s, tag);
      log(s, "note", tag, c.name + " expanded its power base in " + (AREAS[area] ?? area) + ".", "routine");
    }
    return;
  }

  const collapse = focus.effects.some((e) => "setIdeology" in e && e.setIdeology === "emergency_junta" && (!e.tag || e.tag === tag)) ||
    focus.effects.some((e) => "setFlag" in e && (e.setFlag === "usa_fractured")) ||
    /collapse/i.test(focus.id);
  if (collapse && (v.phase === "struggles" || v.phase === "escalation")) {
    const recent = v.lastConflict[tag];
    if (recent === undefined || dayOf(s) - recent > 730) {
      if (!v.queuedCollapses.some((q) => q.tag === tag)) {
        v.queuedCollapses.push({ tag, cause: "The course chosen by " + c.name + ", remembered as \"" + focus.name + "\", has broken the authority of the central government." });
      }
    }
  }
}

function dropPrompts(s: WorldState, predicate: (p: NovelPrompt) => boolean) {
  const v = s.visualNovel!;
  const ids = new Set(v.prompts.filter(predicate).map((p) => p.eventId));
  v.prompts = v.prompts.filter((p) => !ids.has(p.eventId));
  s.pending = s.pending.filter((p) => !(p.kind === "event" && ids.has(p.eventId)));
}

function setGovernment(s: WorldState, tag: string, ideology: string, leader: string) {
  const c = s.countries[tag]!;
  c.ideology = ideology;
  c.leader = leader;
  s.visualNovel!.knownIdeologies[tag] = ideology;
}

function blocFor(s: WorldState, tag: string): string | null {
  const v = s.visualNovel!;
  const c = s.countries[tag];
  if (!c) return null;
  if (c.factionId && s.factions[c.factionId]) return c.factionId;
  const fam = familyOf(c.ideology);
  const green = c.ideology === "atlantic_green" || c.ideology === "green_technocracy" || c.ideology === "eco_socialism";
  const fits = (id: string) => {
    const f = s.factions[id];
    if (!f) return true;
    if (!f.memberTags.length) return true;
    const leader = s.countries[f.leaderTag];
    return !!leader && familyOf(leader.ideology) === fam;
  };
  // Use an existing bloc of the same political family before founding a new one.
  const sameFamily = Object.values(s.factions)
    .filter((f) => f.memberTags.length > 0 && s.countries[f.leaderTag] && familyOf(s.countries[f.leaderTag]!.ideology) === fam)
    .sort((a, b) => b.memberTags.length - a.memberTags.length || a.id.localeCompare(b.id))[0];
  let id: string;
  if (green && s.factions.atlantic_green && fits("atlantic_green")) id = "atlantic_green";
  else if (fits(FAMILY_INFO[fam].blocId)) id = FAMILY_INFO[fam].blocId;
  else if (sameFamily) id = sameFamily.id;
  else {
    id = FAMILY_INFO[fam].blocId;
    let n = 2;
    while (s.factions[id]) id = FAMILY_INFO[fam].blocId + "_" + n++;
  }
  if (!s.factions[id]) s.factions[id] = { id, name: blocNameFor(s, id, fam, tag), leaderTag: tag, memberTags: [] };
  if (!s.factions[id]!.memberTags.length) s.factions[id]!.leaderTag = tag;
  v.blocs[id] = { family: fam, color: id === "atlantic_green" ? "#2f9e6b" : FAMILY_INFO[fam].color };
  return id;
}

const AUTHORED_BLOCS: Record<string, { name: string; family: Family }> = {
  atlantic_green: { name: "Atlantic Green Bloc", family: "democratic" },
  revivalist_axis: { name: "Revivalist Axis", family: "nationalist" },
  red_international: { name: "Red International", family: "revolutionary" },
  kleptocratic_axis: { name: "Kleptocratic Axis", family: "extractive" },
  new_burgundy: { name: "New Burgundy Alliance", family: "neutral" },
};

function blocNameFor(s: WorldState, id: string, fam: Family, leaderTag: string): string {
  const authored = AUTHORED_BLOCS[id];
  if (authored && authored.family === fam) return authored.name;
  if (id === "atlantic_green" && fam === "democratic") return "Atlantic Green Bloc";
  const base = FAMILY_INFO[fam].bloc;
  // A second bloc of the same family is named after its leading country.
  const clash = Object.values(s.factions).some((f) => f.id !== id && f.memberTags.length > 0 && f.name === base);
  return clash ? nm(s, leaderTag) + "-led " + base : base;
}

/**
 * Keep every bloc's character and name in line with its members. A leader whose
 * politics no longer match the bloc hands leadership to a member who shares them,
 * and a bloc is named for the politics its members actually share.
 */
function refreshBlocs(s: WorldState): void {
  const v = s.visualNovel!;
  for (const f of Object.values(s.factions).sort((a, b) => a.id.localeCompare(b.id))) {
    const members = f.memberTags.filter((m) => s.countries[m]);
    if (!members.length) continue;
    if (!members.includes(f.leaderTag)) f.leaderTag = members[0]!;
    const counts = new Map<Family, number>();
    for (const m of members) {
      const fam = familyOf(s.countries[m]!.ideology);
      counts.set(fam, (counts.get(fam) ?? 0) + 1);
    }
    const leaderFam = familyOf(s.countries[f.leaderTag]!.ideology);
    const stored = v.blocs[f.id]?.family;
    let fam: Family = stored && stored !== "custom" ? stored : leaderFam;
    if (!counts.has(fam)) fam = leaderFam;
    if (leaderFam !== fam && counts.has(fam)) {
      const next = members.filter((m) => familyOf(s.countries[m]!.ideology) === fam)
        .sort((a, b) => power(s, b) - power(s, a) || a.localeCompare(b))[0]!;
      f.leaderTag = next;
    } else if (leaderFam !== fam) {
      fam = leaderFam;
    }
    const color = f.id === "atlantic_green" && fam === "democratic" ? "#2f9e6b" : FAMILY_INFO[fam].color;
    v.blocs[f.id] = { family: fam, color };
  }
  for (const f of Object.values(s.factions).sort((a, b) => a.id.localeCompare(b.id))) {
    if (!f.memberTags.length) continue;
    const fam = v.blocs[f.id]?.family;
    if (!fam || fam === "custom") continue;
    f.name = blocNameFor(s, f.id, fam, f.leaderTag);
  }
  bindSubjects(s);
  dissolveLoneBlocs(s);
  for (const f of Object.values(s.factions)) {
    const info = v.blocs[f.id];
    if (!info) continue;
    const subjects = f.memberTags.filter((m) => isAnnexed(s, m)).sort();
    if (subjects.length) info.subjects = subjects;
    else delete info.subjects;
  }
}

function isAnnexed(s: WorldState, tag: string): boolean {
  return s.visualNovel?.dependencies[tag]?.type === "annexed";
}

/** An annexed country belongs to its overlord's bloc, as a subject rather than a voluntary member. */
function bindSubjects(s: WorldState): void {
  const v = s.visualNovel!;
  for (const tag of Object.keys(v.dependencies).sort()) {
    const dep = v.dependencies[tag]!;
    if (dep.type !== "annexed" || !s.countries[tag]) continue;
    const overlord = s.countries[dep.overlord];
    if (!overlord) continue;
    const want = overlord.factionId && s.factions[overlord.factionId] ? overlord.factionId : null;
    const c = s.countries[tag]!;
    if ((c.factionId ?? null) === want) continue;
    if (c.factionId) leaveBloc(s, tag);
    if (want) joinBloc(s, tag, want);
  }
}

/** A bloc needs at least two voluntary members. Otherwise its members go their own way. */
function dissolveLoneBlocs(s: WorldState): void {
  for (const f of Object.values(s.factions).sort((a, b) => a.id.localeCompare(b.id))) {
    const members = f.memberTags.filter((m) => s.countries[m]);
    if (!members.length) continue;
    const voluntary = members.filter((m) => !isAnnexed(s, m));
    if (voluntary.length >= 2) continue;
    for (const m of members) leaveBloc(s, m);
  }
}

export function resolveNovelConflict(s: WorldState, id: string, compromise = false): void {
  const v = s.visualNovel!;
  const conflict = v.conflicts.find((c) => c.id === id);
  if (!conflict || conflict.resolution) return;
  const day = dayOf(s);
  const c = s.countries[conflict.tag]!;

  // If the player never answered before the end, the country is treated as having stayed out.
  for (const b of conflict.eligible) {
    if (!conflict.backers.some((x) => x.tag === b) && !conflict.abstained.includes(b)) conflict.abstained.push(b);
  }
  dropPrompts(s, (p) => p.conflictId === id);

  // A backer that was annexed during the war can no longer decide its outcome.
  conflict.backers = conflict.backers.filter((b) => !!s.countries[b.tag] && independent(s, b.tag));
  let result: DrawResult | null = null;
  let faction: CivilFaction;
  let backer: string | null = null;
  let type: ResolutionType;

  if (compromise) {
    faction = [...conflict.factions].sort((a, b) => b.localSupport - a.localSupport)[0]!;
    type = "local";
  } else {
    result = draw(v, entrantsOf(conflict));
    const winner = result.entrants.find((e) => e.id === result!.winnerId)!;
    faction = conflict.factions.find((f) => f.id === winner.factionId)!;
    backer = winner.backer;
    type = resolutionType(s, conflict, backer);
  }

  release(s, c.tag);
  if (backer && wouldCycle(s, c.tag, backer) && (type === "annexation" || type === "puppet")) type = "protectorate";

  let ideology = faction.ideology;
  let leader = faction.name + " leadership";
  const b = backer ? s.countries[backer]! : null;
  if (b) {
    if (type === "revolution" || type === "annexation" || type === "puppet" || type === "concessions" || type === "protectorate") {
      ideology = b.ideology;
    } else if (type === "elections") {
      ideology = familyOf(faction.ideology) === "democratic" ? faction.ideology :
        familyOf(b.ideology) === "democratic" ? b.ideology : "liberal_democracy";
      leader = "Elected Assembly of " + c.name;
    } else if (type === "neutral") {
      ideology = "new_burgundy";
    }
    if (type === "annexation") leader = nm(s, b.tag) + " Administration";
  }
  if (compromise) {
    ideology = faction.ideology;
    leader = "Transitional Council of " + c.name;
  }
  setGovernment(s, c.tag, ideology, leader);

  if (b) {
    opinion(s, c.tag, b.tag, 75, true);
    opinion(s, b.tag, c.tag, 50, true);
    const depType = type === "annexation" ? "annexed" :
      type === "puppet" || type === "concessions" ? "puppet" : "aligned";
    if (!wouldCycle(s, c.tag, b.tag)) {
      v.dependencies[c.tag] = { overlord: b.tag, type: depType };
      if (depType === "annexed") {
        const region = homeRegion(s, c.tag);
        if (region) region.ownerTag = b.tag;
      }
    }
    const area = v.areas[conflict.area]!;
    changeBase(s, conflict.area, b.tag, 2, "Influence gained by supporting victory in " + c.name);
    if (area[b.tag] && !area[b.tag]!.reason.includes("previous victory")) area[b.tag]!.reason += "; previous victory";
    // Victory can open a foothold next door, but only in one neighboring area and only a modest one.
    const neighbors = (worldData.adjacent as Record<string, string[]>)[conflict.area] ?? [];
    const spread = neighbors.find((a) => v.areas[a] && !v.areas[a]![b.tag]);
    if (spread) v.areas[spread]![b.tag] = { value: 2, reason: "Influence spread after supporting victory in " + c.name, rooted: 0 };

    // Other backers of the same victorious faction also improve relations.
    for (const ally of conflict.backers) {
      if (ally.tag !== b.tag && ally.factionId === faction.id) {
        opinion(s, c.tag, ally.tag, 20);
        opinion(s, ally.tag, b.tag, 15);
        opinion(s, b.tag, ally.tag, 15);
      } else if (ally.factionId !== faction.id) {
        opinion(s, ally.tag, b.tag, -15);
        opinion(s, b.tag, ally.tag, -15);
      }
    }

    const targetBloc = blocFor(s, b.tag);
    if (targetBloc) {
      const bloc = s.factions[targetBloc]!;
      const wasEmpty = bloc.memberTags.length === 0;
      if (!b.factionId) joinBloc(s, b.tag, targetBloc);
      leaveBloc(s, c.tag);
      joinBloc(s, c.tag, targetBloc);
      if (wasEmpty) {
        news(s, narrative("bloc_formed", {
          bloc: bloc.name, members: list([b.name, c.name]), leader: b.name,
          reason: "Their partnership was forged in the war in " + c.name + ".",
        }), b.tag, "faction");
      }
    }
  } else {
    // An independent winner reassesses any inherited alignment.
    const current = c.factionId ? s.factions[c.factionId] : undefined;
    const leaderCountry = current ? s.countries[current.leaderTag] : undefined;
    if (leaderCountry && leaderCountry.tag !== c.tag && !compatible(familyOf(c.ideology), familyOf(leaderCountry.ideology))) leaveBloc(s, c.tag);
  }

  // Backers whose faction lost the war lose part of their standing in the area.
  for (const loser of conflict.backers) {
    if (loser.factionId !== faction.id) changeBase(s, conflict.area, loser.tag, -2, "");
  }

  // A victorious lightweight country becomes able to project influence nearby.
  if (v.lightweight.includes(c.tag) && independent(s, c.tag)) {
    const home = v.areas[conflict.area]!;
    changeBase(s, conflict.area, c.tag, home[c.tag] ? 1 : 2, "Regional standing after reunification");
  }

  const duration = day - conflict.startDay;
  const vars = { country: c.name, faction: faction.name, backer: nm(s, backer), duration: durationText(duration) };
  const content = narrative(compromise ? "compromise" : type, vars);
  conflict.resolution = {
    type, winnerFaction: faction.id, winnerName: faction.name, backer,
    endDay: day, endDate: s.date, draw: result, text: content.text,
  };
  conflict.followUpDay = day + 180;
  v.lastConflict[c.tag] = day;
  c.vars.stability = compromise ? 50 : type === "annexation" ? 38 : 52;
  tension(v, type === "annexation" ? 4 : type === "puppet" || type === "revolution" ? 2 : compromise ? -4 : -1);
  createChapter(s, c.tag, { faction: faction.name, backer, type });

  const player = s.playerTag;
  const involved = !!player && (player === c.tag || conflict.backers.some((x) => x.tag === player));
  if (involved) {
    v.sequence += 1;
    v.news.push({ id: v.sequence, day, date: s.date, kind: "peace", tag: c.tag, title: content.title, text: content.text, conflictId: conflict.id });
    if (v.news.length > 40) v.news.shift();
    log(s, "peace", c.tag, content.title + ". " + content.text);
    prompt(s, {
      kind: "result", title: content.title, text: content.text, conflictId: conflict.id,
      options: [opt("continue", "The world moves on", "Continue to the next chapter.", "ack")],
    });
  } else {
    news(s, content, c.tag, "peace", conflict.id);
  }
}

function followUps(s: WorldState) {
  const v = s.visualNovel!;
  const day = dayOf(s);
  for (const conflict of v.conflicts) {
    const r = conflict.resolution;
    if (!r || conflict.followUp !== null || day < conflict.followUpDay) continue;
    const c = s.countries[conflict.tag];
    if (!c) { conflict.followUp = ""; continue; }
    const superseded = v.conflicts.some((other) => other !== conflict && other.tag === conflict.tag && other.startDay >= r.endDay);
    if (superseded) { conflict.followUp = "A new conflict overtook the previous settlement."; continue; }

    const backer = r.backer;
    const content = narrative("follow_" + r.type, { country: c.name, faction: r.winnerName, backer: nm(s, backer) });
    if (s.playerTag && backer && (s.playerTag === backer || s.playerTag === c.tag)) {
      conflict.followUp = "The governments debated the future of the settlement.";
      const isBacker = s.playerTag === backer;
      prompt(s, {
        kind: "followup", title: content.title, text: content.text, conflictId: conflict.id, other: backer,
        options: [
          opt("keep", isBacker ? "Maintain our influence" : "Honor the agreement with " + nm(s, backer),
            c.name + " remains close to " + nm(s, backer) + ".", "follow_keep"),
          opt("free", isBacker ? "Grant " + c.name + " a freer hand" : "Demand greater independence",
            "Loosen the dependence of " + c.name + " on " + nm(s, backer) + ".", "follow_free"),
        ],
      });
      continue;
    }

    let outcome: string;
    if (!backer) {
      change(c, "stability", 6);
      outcome = c.name + " adopted a compromise constitution, and stability improved.";
    } else {
      const fam = familyOf(s.countries[backer]?.ideology ?? "neutral");
      const liberate = rnd(v) < (fam === "democratic" || fam === "neutral" ? 0.35 : 0.15);
      outcome = applyFollowUp(s, conflict, liberate);
    }
    conflict.followUp = outcome;
    log(s, "event", c.tag, content.title + ". " + outcome, "routine");
  }
}

function applyFollowUp(s: WorldState, conflict: BackedConflict, free: boolean): string {
  const v = s.visualNovel!;
  const c = s.countries[conflict.tag]!;
  const backer = conflict.resolution?.backer ?? null;
  if (!backer || !s.countries[backer]) return c.name + " continued under its own government.";
  const dep = v.dependencies[c.tag];
  if (free) {
    if (dep?.overlord === backer) {
      if (dep.type === "annexed") {
        release(s, c.tag);
        v.dependencies[c.tag] = { overlord: backer, type: "puppet" };
        change(c, "stability", 8);
        tension(v, -1);
        return nm(s, backer) + " ended direct rule in " + c.name + ", which now has a self-governing administration under its protection.";
      }
      if (dep.type === "puppet") {
        v.dependencies[c.tag] = { overlord: backer, type: "aligned" };
      } else {
        delete v.dependencies[c.tag];
      }
    }
    change(c, "stability", 8);
    opinion(s, backer, c.tag, -10);
    tension(v, -1);
    return c.name + " gained greater independence from " + nm(s, backer) + ".";
  }
  change(c, "stability", conflict.resolution?.type === "annexation" ? -2 : 4);
  opinion(s, c.tag, backer, 10);
  return c.name + " reaffirmed its close relationship with " + nm(s, backer) + ".";
}

function reviewBlocs(s: WorldState) {
  const v = s.visualNovel!;
  const day = dayOf(s);

  // Register blocs created by authored module effects.
  for (const f of Object.values(s.factions)) {
    if (!v.blocs[f.id]) {
      const leader = s.countries[f.leaderTag];
      const fam = leader ? familyOf(leader.ideology) : "neutral";
      v.blocs[f.id] = { family: fam, color: FAMILY_INFO[fam].color };
    }
    f.memberTags = f.memberTags.filter((m) => s.countries[m]?.factionId === f.id);
    for (const c of Object.values(s.countries)) {
      if (c.factionId === f.id && !f.memberTags.includes(c.tag)) f.memberTags.push(c.tag);
    }
    if (f.memberTags.length && !f.memberTags.includes(f.leaderTag)) f.leaderTag = f.memberTags[0]!;
  }

  const tags = Object.keys(s.countries).sort();
  // Rotate the review order so the same country does not always move first.
  if (tags.length) {
    const offset = Math.floor(rnd(v) * tags.length);
    tags.push(...tags.splice(0, offset));
  }
  let changes = 0;
  for (const tag of tags) {
    if (changes >= 3) break;
    const c = s.countries[tag]!;
    const fam = familyOf(c.ideology);
    const dep = v.dependencies[tag];
    if (dep && (dep.type === "puppet" || dep.type === "annexed")) {
      const overlord = s.countries[dep.overlord];
      if (overlord?.factionId && c.factionId !== overlord.factionId) joinBloc(s, tag, overlord.factionId);
      continue;
    }
    if (tag === s.playerTag) continue;
    const current = c.factionId ? s.factions[c.factionId] : undefined;
    if (current) {
      const leader = s.countries[current.leaderTag];
      const since = day - (v.blocJoined[tag] ?? v.enabledDay);
      if (!leader) { leaveBloc(s, tag); continue; }
      if (leader.tag === tag) continue;
      const blocFam = v.blocs[current.id]?.family;
      const tied = dep?.overlord === leader.tag || dep?.overlord === current.leaderTag;
      const incompatible = blocFam && blocFam !== "custom"
        ? fam !== blocFam && !(tied && compatible(fam, blocFam))
        : !compatible(fam, familyOf(leader.ideology));
      const hostile = (c.opinions[leader.tag] ?? 0) <= -30;
      if ((incompatible || hostile) && since >= 90) {
        const reason = incompatible
          ? "Its government, now committed to " + ideologyLabel(c.ideology) + ", no longer shares the direction set by " + leader.name + "."
          : "Relations with " + leader.name + " have deteriorated beyond repair.";
        leaveBloc(s, tag);
        v.blocChanges += 1;
        news(s, narrative("bloc_leave", { country: c.name, bloc: current.name, reason }), tag, "faction");
        // A departing dependent that was only aligned also ends that alignment.
        if (dep?.type === "aligned") delete v.dependencies[tag];
        changes += 1;
      }
      continue;
    }

    // Blocs emerge gradually; early in the game countries first choose their own paths.
    if (day - v.enabledDay < 120) continue;
    if (rnd(v) > (v.tension >= 50 ? 0.7 : 0.5)) continue;

    const candidates = Object.values(s.factions).filter((f) => {
      const leader = s.countries[f.leaderTag];
      if (!(f.memberTags.length > 0 && !!leader && leader.tag !== tag && (c.opinions[leader.tag] ?? 0) > -20)) return false;
      const blocFam = v.blocs[f.id]?.family ?? familyOf(leader.ideology);
      // A bloc is named for the politics its members share, so a voluntary member must share that character.
      return blocFam === fam;
    });
    const chosen = weighted(v, candidates, (f) => {
      const leader = s.countries[f.leaderTag]!;
      return (familyOf(leader.ideology) === fam ? 4 : 1.5) + Math.max(0, c.opinions[leader.tag] ?? 0) / 20 +
        (v.countryAreas[tag] === v.countryAreas[leader.tag] ? 1 : 0);
    });
    if (chosen) {
      const leader = s.countries[chosen.leaderTag]!;
      joinBloc(s, tag, chosen.id);
      const shared = v.conflicts.some((w) => w.resolution && (
        (w.tag === tag && w.resolution.backer === leader.tag) ||
        (w.backers.some((b) => b.tag === tag && w.backers.some((o) => o.tag === leader.tag && o.factionId === b.factionId)))));
      const reason = shared
        ? "The two countries supported the same cause in an earlier war."
        : v.tension >= 50
          ? "Rising world tension has persuaded it to seek protection among governments with similar aims."
          : "Its commitment to " + ideologyLabel(c.ideology) + " brings it close to " + leader.name + ".";
      news(s, narrative("bloc_join", { country: c.name, bloc: chosen.name, reason }), tag, "faction");
      tension(v, 0.5);
      changes += 1;
      continue;
    }

    const partner = tags.find((other) => {
      const o = s.countries[other]!;
      return other !== tag && !o.factionId && other !== s.playerTag && independent(s, other) &&
        familyOf(o.ideology) === fam && (c.opinions[other] ?? 0) > -20 && (o.opinions[tag] ?? 0) > -20;
    });
    if (partner) {
      const founder = power(s, partner) > power(s, tag) ? partner : tag;
      const id = blocFor(s, founder);
      if (!id) continue;
      const f = s.factions[id]!;
      const wasEmpty = f.memberTags.length === 0;
      joinBloc(s, founder, id);
      joinBloc(s, founder === tag ? partner : tag, id);
      const names = [s.countries[founder]!.name, s.countries[founder === tag ? partner : tag]!.name];
      news(s, wasEmpty
        ? narrative("bloc_formed", {
            bloc: f.name, members: list(names), leader: nm(s, founder),
            reason: "They share a commitment to " + FAMILY_INFO[fam].label.toLowerCase() + " government and want a stronger voice abroad.",
          })
        : narrative("bloc_join", { country: list(names), bloc: f.name, reason: "Their governments share similar political aims." }),
        founder, "faction");
      tension(v, 1);
      changes += 1;
    }
  }
}

function blocPower(s: WorldState, id: string): number {
  const f = s.factions[id];
  if (!f) return 0;
  return Math.max(1, Math.round(f.memberTags.reduce((n, tag) => n + power(s, tag), 0)));
}

export function finalEntrants(s: WorldState): DrawEntrant[] {
  const f = s.visualNovel?.final;
  if (!f) return [];
  return [
    { id: f.a, label: f.aName, factionId: f.a, backer: null, weight: blocPower(s, f.a) + f.boostA, detail: "Combined strength of member countries" },
    { id: f.b, label: f.bName, factionId: f.b, backer: null, weight: blocPower(s, f.b) + f.boostB, detail: "Combined strength of member countries" },
  ];
}

function advancePhases(s: WorldState) {
  const v = s.visualNovel!;
  const day = dayOf(s);
  const elapsed = day - v.enabledDay;
  if (v.phase === "struggles" && v.tension >= 45) {
    v.phase = "escalation";
    news(s, narrative("escalation", {}), null, "note");
  }
  if ((v.phase === "struggles" || v.phase === "escalation") &&
      ((elapsed >= 365 * 5 && v.tension >= 75) || elapsed >= 365 * 7)) {
    v.phase = "gathering";
    v.queuedCollapses = [];
    // Existing wars receive a shorter closing deadline during the gathering.
    for (const c of activeConflicts(s)) c.deadlineDay = Math.min(c.deadlineDay, Math.max(day + 90, c.startDay + MIN_CONFLICT_DAYS));
    news(s, narrative("gathering", {}), null, "note");
  }
  if (v.phase === "gathering" && activeConflicts(s).length === 0) {
    const blocs = Object.values(s.factions).filter((f) => f.memberTags.length > 0)
      .sort((a, b) => blocPower(s, b.id) - blocPower(s, a.id) || a.id.localeCompare(b.id));
    if (blocs.length < 2) {
      v.phase = "after";
      const content = { kind: "final", title: "A world without rival blocs", text: "World tension has reached its height, but no second bloc remains to challenge the existing order. The great powers sign a general treaty, and the countries of the world turn toward reconstruction." };
      tension(v, -40);
      if (s.playerTag) prompt(s, { kind: "final_result", title: content.title, text: content.text, options: [opt("continue", "Continue", "Continue playing in the postwar world.", "ack")] });
      news(s, content, null, "peace");
      return;
    }
    const a = blocs[0]!;
    const b = blocs.slice(1).find((f) => {
      const x = s.countries[a.leaderTag], y = s.countries[f.leaderTag];
      return x && y && !compatible(familyOf(x.ideology), familyOf(y.ideology));
    }) ?? blocs[1]!;
    v.phase = "final";
    v.final = {
      a: a.id, b: b.id, aName: a.name, bName: b.name, startDay: day,
      endDay: day + 180 + Math.floor(rnd(v) * 151), deadlineDay: day + 365,
      boostA: 0, boostB: 0, winner: null, draw: null, text: null,
    };
    const content = narrative("final_start", { blocA: a.name, blocB: b.name });
    news(s, content, null, "war");
    if (s.playerTag) {
      const p = s.countries[s.playerTag]!;
      const options: NovelOption[] = [];
      for (const side of [a, b]) {
        const other = side.id === a.id ? b : a;
        if (p.factionId === other.id) continue;
        options.push(opt("final:" + side.id, "Support " + side.name, "Add strength to " + side.name + " in the final draw.", "final", side.id));
      }
      options.push(opt("final:none", "Call for restraint", "Stay out of the contest and gain stability at home.", "final_none"));
      prompt(s, { kind: "final", title: content.title, text: content.text, options });
    }
  }
  if (v.phase === "final" && v.final && !v.final.winner && (day >= v.final.endDay || day >= v.final.deadlineDay)) {
    const f = v.final;
    dropPrompts(s, (p) => p.kind === "final");
    const result = draw(v, finalEntrants(s));
    f.draw = result;
    f.winner = result.winnerId;
    const win = s.factions[result.winnerId]!;
    const loseId = result.winnerId === f.a ? f.b : f.a;
    const lose = s.factions[loseId]!;
    const winnerName = win.name;
    const loserName = lose.name;
    const champion = s.countries[win.leaderTag]!;
    const defeated = s.countries[lose.leaderTag]!;
    const fam = familyOf(champion.ideology);
    let outcome: string;
    const members = [...lose.memberTags];

    if (fam === "democratic") {
      setGovernment(s, defeated.tag, champion.ideology, "Elected Assembly of " + defeated.name);
      outcome = champion.name + " required " + defeated.name + " to hold supervised elections and allowed the other defeated members to choose their own future. " + loserName + " was dissolved.";
      for (const m of members) leaveBloc(s, m);
    } else if (fam === "neutral" || fam === "technocratic") {
      outcome = champion.name + " imposed a treaty of mutual borders and inspections. " + loserName + " was dissolved, and its members returned home as independent states.";
      for (const m of members) leaveBloc(s, m);
    } else {
      setGovernment(s, defeated.tag, champion.ideology, "Transition Government of " + defeated.name);
      leaveBloc(s, defeated.tag);
      if (!wouldCycle(s, defeated.tag, champion.tag) && v.dependencies[champion.tag]?.overlord !== defeated.tag) {
        release(s, defeated.tag);
        v.dependencies[defeated.tag] = { overlord: champion.tag, type: "puppet" };
      }
      joinBloc(s, defeated.tag, win.id);
      for (const m of members) {
        if (m === defeated.tag || !s.countries[m]) continue;
        leaveBloc(s, m);
        const member = s.countries[m]!;
        if (fam === "revolutionary") setGovernment(s, m, champion.ideology, "Revolutionary Council of " + member.name);
        if (fam === "revolutionary" || rnd(v) < 0.5) joinBloc(s, m, win.id);
      }
      outcome = fam === "revolutionary"
        ? champion.name + " spread its revolution through the defeated bloc, and many of its former members joined " + winnerName + "."
        : champion.name + " installed a dependent government in " + defeated.name + ". " + loserName + " broke apart, and several of its members entered " + winnerName + ".";
      createChapter(s, defeated.tag, { faction: "The transition government", backer: champion.tag, type: "puppet" });
    }
    const content = narrative("final_end", { winner: winnerName, loser: loserName, duration: durationText(day - f.startDay), result: outcome });
    f.text = content.text;
    f.endDay = day;
    v.phase = "after";
    v.tension = 20;
    s.globalFlags.push("vn_postwar_order");
    news(s, content, champion.tag, "peace");
    if (s.playerTag) prompt(s, {
      kind: "final_result", title: content.title, text: content.text,
      options: [opt("continue", "Begin the postwar era", "Continue playing. New local conflicts remain rare while the postwar order holds.", "ack")],
    });
  }
}

function trackIdeologies(s: WorldState) {
  const v = s.visualNovel!;
  for (const c of Object.values(s.countries)) {
    const old = v.knownIdeologies[c.tag];
    if (old === undefined) { v.knownIdeologies[c.tag] = c.ideology; continue; }
    if (old !== c.ideology) {
      v.knownIdeologies[c.tag] = c.ideology;
      v.foreignChanges.push({ tag: c.tag, from: old, to: c.ideology, day: dayOf(s) });
      if (v.foreignChanges.length > 20) v.foreignChanges.shift();
      tension(v, 1);
    }
  }
  const day = dayOf(s);
  if (day < v.nextNewsDay) return;
  const changes = v.foreignChanges.filter((x) => x.day === day);
  for (const ch of changes) {
    const c = s.countries[ch.tag]!;
    const p = s.playerTag ? s.countries[s.playerTag] : undefined;
    const reaction = p && p.tag !== c.tag
      ? compatible(familyOf(p.ideology), familyOf(c.ideology))
        ? "In " + p.name + ", officials welcomed the prospect of a closer partner."
        : "In " + p.name + ", officials warned that the change could produce a new rival."
      : "Crowds gathered in the capital to debate what the change would mean.";
    if (p && p.tag === c.tag) continue;
    news(s, narrative("foreign_change", {
      country: c.name, from: ideologyLabel(ch.from), ideology: ideologyLabel(ch.to),
      leader: c.leader || "The government", reaction,
    }), c.tag, "ideology");
    v.nextNewsDay = day + 60;
    break;
  }
}

function playerStory(s: WorldState) {
  const v = s.visualNovel!;
  const day = dayOf(s);
  if (day < v.nextStoryDay) return;
  const player = s.playerTag;
  if (!player || !s.countries[player]) {
    v.nextStoryDay = day + 30;
    return;
  }
  if (s.pending.some((p) => p.kind === "event")) return;
  const c = s.countries[player]!;
  const fam = familyOf(c.ideology);
  v.storyCount += 1;

  type Candidate = { key: string; content: { title: string; text: string }; options: NovelOption[]; other?: string; conflictId?: string; kind: string };
  const domestic: Candidate[] = [];
  const cross: Candidate[] = [];
  const base = { country: c.name, ideology: ideologyLabel(c.ideology) };
  const ownWar = activeConflicts(s).find((w) => w.tag === player);
  const dep = v.dependencies[player];

  if (ownWar) {
    const strongest = [...ownWar.factions].sort((a, b) => b.localSupport - a.localSupport)[0]!;
    domestic.push({
      key: "domestic_war", kind: "domestic", conflictId: ownWar.id, content: narrative("domestic_war", base),
      options: [
        opt("rally", "Rally behind the " + strongest.name, "Increase support for this faction.", "civil", strongest.id),
        opt("civilians", "Open humanitarian corridors", "Gain 6 stability and reduce world tension.", "humanitarian"),
      ],
    });
  }
  if (dep && s.countries[dep.overlord]) {
    domestic.push({
      key: "domestic_dependent", kind: "domestic", other: dep.overlord,
      content: narrative("domestic_dependent", { ...base, overlord: nm(s, dep.overlord) }),
      options: [
        opt("obey", "Follow the instructions", "Improve relations with " + nm(s, dep.overlord) + " and gain political influence.", "dep_obey"),
        opt("resist", "Resist the instructions", dep.type === "annexed" ? "Gain stability, but relations worsen." : "Reduce your dependence and worsen relations with your patron.", "dep_resist"),
      ],
    });
  }
  const domesticKey = "domestic_" + fam;
  domestic.push({
    key: domesticKey, kind: "domestic", content: narrative(domesticKey, base),
    options: [
      opt("firm", "Press ahead with the government's program", "Gain 6 political influence. World tension rises slightly.", "firm"),
      opt("compromise", "Compromise with domestic critics", "Gain 7 stability and lose 2 political influence.", "domestic_compromise"),
      opt("abroad", "Turn attention toward gaining influence abroad", "Expand your power base into a neighboring area. Lose 3 stability.", "domestic_abroad"),
    ],
  });

  const others = Object.keys(s.countries).sort().filter((t) => t !== player && independent(s, t));
  const recent = v.foreignChanges.slice().reverse().filter((x) => x.tag !== player && day - x.day <= 365);
  const related = others.map((t) => {
    const area = v.countryAreas[t] ?? "other";
    const hasBase = (v.areas[area]?.[player]?.value ?? 0) > 0;
    const changed = recent.some((x) => x.tag === t);
    return { t, w: (changed ? 4 : 1) * (hasBase ? 2 : 0.5) * (v.lightweight.includes(t) && !changed ? 0.4 : 1) };
  });
  // Prefer countries not used in the immediately preceding story.
  const previous = v.lastTemplates[v.lastTemplates.length - 1] ?? "";
  for (let i = 0; i < 2 && related.length; i++) {
    const pick = weighted(v, related, (x) => previous.endsWith(":" + x.t) ? 0.1 : x.w);
    if (!pick) continue;
    const o = s.countries[pick.t]!;
    const ch = recent.find((x) => x.tag === o.tag);
    const note = ch
      ? o.name + " recently moved from " + ideologyLabel(ch.from) + " to " + ideologyLabel(o.ideology) + "."
      : "Under " + (o.leader || "its government") + ", " + o.name + " is pursuing " + ideologyLabel(o.ideology) + ".";
    const aligned = compatible(fam, familyOf(o.ideology));
    const vars = { ...base, other: o.name, otherNote: note, otherIdeology: ideologyLabel(o.ideology) };
    if (aligned) {
      const canJoin = !!o.factionId && o.factionId !== c.factionId;
      cross.push({
        key: "cross_aligned:" + o.tag, kind: "cross", other: o.tag, content: narrative("cross_aligned", vars),
        options: [
          canJoin
            ? opt("join", "Join " + s.factions[o.factionId!]!.name, "Enter the bloc led by " + nm(s, s.factions[o.factionId!]!.leaderTag) + " and improve relations.", "join_other")
            : opt("ally", "Form a partnership", "Build a partnership and bring your countries into the same bloc.", "ally"),
          opt("trade", "Cooperate without binding commitments", "Improve relations moderately and keep your freedom to choose allies.", "trade"),
          opt("decline", "Politely decline", "Keep your distance. Relations cool slightly.", "cool"),
        ],
      });
    } else {
      cross.push({
        key: "cross_opposed:" + o.tag, kind: "cross", other: o.tag, content: narrative("cross_opposed", vars),
        options: [
          opt("stand", "Reject the proposal publicly", "Gain 5 political influence. Relations worsen and world tension rises.", "stand"),
          opt("dialogue", "Invite " + o.name + " to quiet talks", "Improve relations and reduce world tension.", "dialogue"),
          opt("adopt", "Open your country to some of its ideas", "Improve relations greatly and gain 3 stability, at the cost of 4 political influence.", "adopt"),
        ],
      });
    }
  }

  for (const w of activeConflicts(s)) {
    if (w.tag === player || w.backers.some((b) => b.tag === player)) continue;
    const f = preferredFaction(s, w, player);
    const canBack = w.eligible.includes(player);
    cross.push({
      key: "cross_refugees:" + w.tag, kind: "cross", other: w.tag, conflictId: w.id,
      content: narrative("cross_refugees", { ...base, other: nm(s, w.tag), otherFaction: f.name }),
      options: [
        canBack
          ? opt("recognize", "Recognize and back the " + f.name, "Enter the conflict as a backer of this faction.", "back", f.id)
          : opt("recognize", "Recognize the " + f.name, "Gain political influence. Your country has no power base there and cannot enter the war.", "recognize"),
        opt("shelter", "Offer humanitarian shelter", "Gain 3 stability and reduce world tension.", "humanitarian"),
        opt("close", "Close the border", "Lose 2 stability. Relations with this country worsen.", "cool"),
      ],
    });
    break;
  }

  const lastResolved = [...v.conflicts].reverse().find((w) =>
    w.resolution?.backer && w.tag !== player && day - w.resolution.endDay < 365 &&
    w.resolution.backer !== player);
  if (lastResolved?.resolution) {
    const patron = lastResolved.resolution.backer!;
    const o = s.countries[lastResolved.tag]!;
    cross.push({
      key: "cross_victory:" + o.tag, kind: "cross", other: patron, conflictId: lastResolved.id,
      content: narrative("cross_victory", {
        ...base, other: o.name,
        otherNote: lastResolved.resolution.winnerName + " now governs " + o.name + " with the support of " + nm(s, patron) + ".",
      }),
      options: [
        opt("accept", "Accept the new order there", "Improve relations with " + nm(s, patron) + ".", "dialogue"),
        opt("protest", "Condemn foreign domination", "Gain 5 political influence. Relations with " + nm(s, patron) + " worsen.", "stand"),
        opt("mission", "Open a mission to the region", "Gain a power base in " + (AREAS[lastResolved.area] ?? "the region") + ".", "mission", lastResolved.area),
      ],
    });
  }

  const wantCross = v.storyCount % 2 === 1;
  let pool = wantCross && cross.length ? cross : domestic;
  const fresh = pool.filter((x) => !v.lastTemplates.slice(-2).includes(x.key));
  if (fresh.length) pool = fresh;
  const chosen = weighted(v, pool, () => 1);
  if (chosen) {
    v.lastTemplates.push(chosen.key);
    if (v.lastTemplates.length > 8) v.lastTemplates.shift();
    prompt(s, {
      kind: chosen.kind, title: chosen.content.title, text: chosen.content.text, options: chosen.options,
      ...(chosen.other ? { other: chosen.other } : {}),
      ...(chosen.conflictId ? { conflictId: chosen.conflictId } : {}),
    });
  }
  v.nextStoryDay = day + 90 + Math.floor(rnd(v) * 46);
}

function addBacker(s: WorldState, conflict: BackedConflict, tag: string, factionId: string): boolean {
  const v = s.visualNovel!;
  if (conflict.resolution || !conflict.factions.some((f) => f.id === factionId)) return false;
  const base = v.areas[conflict.area]?.[tag];
  if (!base || !hasPowerBase(s, tag, conflict.area) || tag === conflict.tag) return false;
  conflict.backers = conflict.backers.filter((b) => b.tag !== tag);
  conflict.abstained = conflict.abstained.filter((t) => t !== tag);
  const b: Backer = { tag, factionId, weight: backerWeight(s, conflict, tag, factionId), reason: base.reason };
  conflict.backers.push(b);
  if (!conflict.eligible.includes(tag)) conflict.eligible.push(tag);
  const f = conflict.factions.find((x) => x.id === factionId)!;
  log(s, "war", tag, nm(s, tag) + " is backing the " + f.name + " in " + nm(s, conflict.tag) + ".", "routine");
  return true;
}

export function resolveNovelPrompt(s: WorldState, eventId: string, optionId: string): boolean {
  const v = s.visualNovel;
  if (!v) return false;
  const p = v.prompts.find((x) => x.eventId === eventId);
  if (!p) return false;
  const o = p.options.find((x) => x.id === optionId);
  if (!o) return false;
  const c = s.countries[p.tag];
  const conflict = p.conflictId ? v.conflicts.find((w) => w.id === p.conflictId) : undefined;
  v.prompts = v.prompts.filter((x) => x.eventId !== eventId);
  s.pending = s.pending.filter((x) => !(x.kind === "event" && x.eventId === eventId));
  if (!c) return true;
  const other = p.other && s.countries[p.other] ? s.countries[p.other]! : null;

  switch (o.action) {
    case "back":
      if (conflict && o.value) addBacker(s, conflict, c.tag, o.value);
      break;
    case "abstain":
      if (conflict && !conflict.abstained.includes(c.tag)) conflict.abstained.push(c.tag);
      change(c, "stability", 3);
      break;
    case "civil":
      if (conflict && !conflict.resolution && o.value) {
        const f = conflict.factions.find((x) => x.id === o.value);
        if (f) {
          f.localSupport += 4;
          for (const b of conflict.backers) if (b.factionId === f.id) b.weight += 2;
        }
      }
      break;
    case "civil_none":
    case "humanitarian":
      change(c, "stability", o.action === "humanitarian" ? 3 : 5);
      tension(v, -1);
      break;
    case "follow_keep":
    case "follow_free":
      if (conflict) conflict.followUp = applyFollowUp(s, conflict, o.action === "follow_free");
      break;
    case "dep_obey":
      if (other) { opinion(s, c.tag, other.tag, 15); opinion(s, other.tag, c.tag, 15); }
      change(c, "political_power", 5);
      break;
    case "dep_resist": {
      const dep = v.dependencies[c.tag];
      change(c, "stability", 4);
      if (dep) {
        opinion(s, dep.overlord, c.tag, -25);
        if (dep.type === "puppet") v.dependencies[c.tag] = { overlord: dep.overlord, type: "aligned" };
        else if (dep.type === "aligned") delete v.dependencies[c.tag];
      }
      break;
    }
    case "firm":
      change(c, "political_power", 6);
      tension(v, 1);
      break;
    case "domestic_compromise":
      change(c, "stability", 7);
      change(c, "political_power", -2);
      break;
    case "domestic_abroad": {
      change(c, "stability", -3);
      const area = expandInfluence(s, c.tag, undefined, 2);
      log(s, "note", c.tag, c.name + " expanded its power base in " + (AREAS[area] ?? area) + ".", "routine");
      break;
    }
    case "join_other":
      if (other?.factionId) {
        joinBloc(s, c.tag, other.factionId);
        opinion(s, c.tag, other.tag, 20);
        opinion(s, other.tag, c.tag, 20);
      }
      break;
    case "ally":
      if (other) {
        let id = c.factionId ?? other.factionId;
        if (!id) {
          id = blocFor(s, c.tag);
          if (id) joinBloc(s, c.tag, id);
        }
        if (id) {
          joinBloc(s, other.tag, id);
          news(s, { kind: "news", title: c.name + " and " + other.name + " stand together", text: c.name + " and " + other.name + " have formed a partnership within " + s.factions[id]!.name + "." }, c.tag, "faction");
        }
        opinion(s, c.tag, other.tag, 25);
        opinion(s, other.tag, c.tag, 25);
      }
      break;
    case "trade":
    case "dialogue":
      if (other) { opinion(s, c.tag, other.tag, 15); opinion(s, other.tag, c.tag, 15); }
      if (o.action === "dialogue") tension(v, -2);
      break;
    case "cool":
      if (other) opinion(s, other.tag, c.tag, -10);
      if (p.options.some((x) => x.id === "close") && o.id === "close") change(c, "stability", -2);
      break;
    case "stand":
      change(c, "political_power", 5);
      tension(v, 2);
      if (other) { opinion(s, other.tag, c.tag, -20); opinion(s, c.tag, other.tag, -10); }
      break;
    case "adopt":
      change(c, "political_power", -4);
      change(c, "stability", 3);
      if (other) { opinion(s, c.tag, other.tag, 30); opinion(s, other.tag, c.tag, 30); }
      break;
    case "recognize":
      change(c, "political_power", 4);
      break;
    case "mission":
      if (o.value) expandInfluence(s, c.tag, o.value, 2);
      break;
    case "final":
      if (v.final && o.value) {
        const bonus = Math.max(3, Math.round(power(s, c.tag)));
        if (o.value === v.final.a) v.final.boostA += bonus;
        if (o.value === v.final.b) v.final.boostB += bonus;
      }
      break;
    case "final_none":
      change(c, "stability", 6);
      break;
    case "ack":
      break;
  }
  if (o.action !== "ack") log(s, "event", c.tag, p.title + ": " + o.label + ".", "routine");
  return true;
}

/** Settle outstanding interactive prompts when their player becomes an observer or changes country. */
export function clearNovelPrompts(s: WorldState, nextPlayer: string | null): void {
  const v = s.visualNovel;
  if (!v) return;
  for (const p of [...v.prompts]) {
    if (p.tag === nextPlayer) continue;
    const fallback = p.options.find((o) => o.action === "abstain" || o.action === "ack") ?? p.options[p.options.length - 1]!;
    resolveNovelPrompt(s, p.eventId, fallback.id);
  }
}

export interface NovelDecision {
  id: string;
  name: string;
  description: string;
  cost: number;
  available: boolean;
  reason?: string;
}

export function novelDecisions(s: WorldState): NovelDecision[] {
  const v = s.visualNovel;
  const tag = s.playerTag;
  if (!v || !tag || !s.countries[tag]) return [];
  const c = s.countries[tag]!;
  const day = dayOf(s);
  const out: NovelDecision[] = [];
  const add = (id: string, name: string, description: string, cost: number, blocked?: string) => {
    const until = v.cooldowns[tag + ":" + id] ?? 0;
    const reason = blocked ?? (until > day ? "Available again in " + Math.ceil(until - day) + " days." :
      (c.vars.political_power ?? 0) < cost ? "Not enough political influence." : undefined);
    out.push({ id, name, description, cost, available: !reason, ...(reason ? { reason } : {}) });
  };
  add("stabilize", "Restore confidence at home", "Raise stability by 10. Stable countries are less likely to fall into conflict.", 10,
    (c.vars.stability ?? 0) >= 100 ? "Stability is already at its highest." : undefined);
  add("envoys", "Send envoys abroad", "Build or strengthen a power base in a neighboring area, allowing you to back factions in its wars.", 12,
    !independent(s, tag) ? "Your country is under foreign administration." : undefined);
  add("peace", "Call for international restraint", "Lower world tension by 5.", 10);
  if (c.factionId) add("leave", "Leave " + (s.factions[c.factionId]?.name ?? "your bloc"), "Your country becomes independent of this bloc.", 5);
  else {
    const partner = Object.values(s.factions)
      .filter((f) => f.memberTags.length && f.leaderTag !== tag && s.countries[f.leaderTag] &&
        familyOf(c.ideology) === (v.blocs[f.id]?.family ?? familyOf(s.countries[f.leaderTag]!.ideology)))
      .sort((a, b) => b.memberTags.length - a.memberTags.length)[0];
    if (partner) add("join:" + partner.id, "Join " + partner.name, "Enter this bloc, whose leading government shares compatible aims.", 5);
  }
  for (const w of activeConflicts(s)) {
    const mine = w.backers.find((b) => b.tag === tag);
    const country = nm(s, w.tag);
    if (mine) {
      const f = w.factions.find((x) => x.id === mine.factionId)!;
      add("reinforce:" + w.id, "Reinforce the " + f.name, "Increase your weight in the draw for " + country + " by 6. This can be done once per war.", 10,
        mine.reinforced ? "You have already reinforced this faction." : undefined);
    } else if (w.eligible.includes(tag) && tag !== w.tag && !v.prompts.some((p) => p.conflictId === w.id && p.kind === "back")) {
      for (const f of w.factions) {
        add("intervene:" + w.id + ":" + f.id, "Back the " + f.name + " in " + country,
          "Join this war late as a backer. " + ideologyLabel(f.ideology) + ".", 8);
      }
    }
    if (mine || w.tag === tag || w.eligible.includes(tag)) {
      add("mediate:" + w.id, "Mediate peace in " + country,
        "End the war through a transitional settlement after at least 90 days. The strongest local faction chairs the new council, and world tension falls.",
        18, day - w.startDay < 90 ? "Mediation becomes possible after 90 days of war." : undefined);
    }
  }
  return out;
}

export function takeNovelDecision(s: WorldState, id: string): boolean {
  const v = s.visualNovel;
  const tag = s.playerTag;
  if (!v || !tag) return false;
  const d = novelDecisions(s).find((x) => x.id === id);
  if (!d || !d.available) return false;
  const c = s.countries[tag]!;
  const [action, a, b] = id.split(":");
  let detail = "";
  switch (action) {
    case "stabilize": change(c, "stability", 10); break;
    case "envoys": {
      const area = expandInfluence(s, tag, undefined, 2);
      detail = " " + c.name + " now has greater influence in " + (AREAS[area] ?? area) + ".";
      break;
    }
    case "peace": tension(v, -5); break;
    case "leave":
      leaveBloc(s, tag);
      v.blocChanges += 1;
      break;
    case "join":
      if (a) joinBloc(s, tag, a);
      break;
    case "reinforce": {
      const w = v.conflicts.find((x) => x.id === a);
      const mine = w?.backers.find((x) => x.tag === tag);
      if (mine) { mine.weight += 6; mine.reinforced = true; }
      break;
    }
    case "intervene": {
      const w = v.conflicts.find((x) => x.id === a);
      if (!w || !b || !addBacker(s, w, tag, b)) return false;
      break;
    }
    case "mediate":
      if (a) resolveNovelConflict(s, a, true);
      break;
    default: return false;
  }
  change(c, "political_power", -d.cost);
  v.cooldowns[tag + ":" + id] = dayOf(s) + 180;
  log(s, "decision", tag, c.name + ": " + d.name + "." + detail);
  return true;
}

function scheduleConflict(s: WorldState) {
  const v = s.visualNovel!;
  const day = dayOf(s);
  const active = activeConflicts(s);

  if (v.phase === "gathering" || v.phase === "final") return;

  while (v.queuedCollapses.length && activeConflicts(s).length < 4) {
    const q = v.queuedCollapses.shift()!;
    if (v.phase === "after") break;
    startConflict(s, q.tag, "collapse", q.cause);
  }
  if (day < v.nextConflictDay) return;
  if (activeConflicts(s).length >= 3) {
    v.nextConflictDay = day + 30;
    return;
  }

  const candidates = Object.keys(s.countries).sort().filter((tag) => {
    if (active.some((c) => c.tag === tag)) return false;
    const last = v.lastConflict[tag];
    return last === undefined || day - last >= 4 * 365;
  });
  let tag: string | null = null;
  if (v.conflicts.length === 0 && candidates.includes("MOZ")) tag = "MOZ";
  else {
    tag = weighted(v, candidates, (t) => {
      const c = s.countries[t]!;
      let w = v.lightweight.includes(t) ? 3 : 0.65;
      if (["USA", "CHN", "RUS"].includes(t)) w *= 0.3;
      const stability = c.vars.stability ?? 50;
      if (stability < 40) w *= 1.8;
      else if (stability > 75) w *= 0.5;
      if (c.ideology === "emergency_junta") w *= 1.5;
      if (t === s.playerTag) w *= 0.7;
      return w;
    });
  }
  if (tag && (v.phase !== "after" || rnd(v) < 0.35)) startConflict(s, tag, "crisis");
  const base = v.tension >= 60 ? 120 : 150;
  v.nextConflictDay = day + base + Math.floor(rnd(v) * 121);
}

export function advanceVisualNovel(s: WorldState): void {
  const v = s.visualNovel;
  if (!v) return;
  const day = dayOf(s);
  const unit = unitOf(s);
  const crossed = (period: number) => Math.floor(day / period) > Math.floor((day - unit) / period);

  trackIdeologies(s);
  if (crossed(180)) driftInfluence(s);
  if (crossed(30)) {
    if (v.phase !== "after") tension(v, v.phase === "final" ? 0.3 : 0.65);
    else tension(v, 0.1);
    for (const c of Object.values(s.countries)) {
      c.vars.political_power = clamp((c.vars.political_power ?? 0) + 2);
    }
  }

  for (const w of activeConflicts(s)) {
    const elapsed = day - w.startDay;
    if (day >= w.deadlineDay) {
      resolveNovelConflict(s, w.id);
    } else if (elapsed >= MIN_CONFLICT_DAYS &&
      Math.floor(elapsed / 30) > Math.floor((elapsed - unit) / 30)) {
      const chance = elapsed < 365 ? 0.10 : 0.18;
      if (rnd(v) < chance) resolveNovelConflict(s, w.id);
    }
  }
  followUps(s);
  scheduleConflict(s);
  if (crossed(120)) reviewBlocs(s);
  refreshBlocs(s);
  advancePhases(s);
  playerStory(s);

  // Keep old resolved conflicts bounded while retaining every unresolved follow-up.
  if (v.conflicts.length > 40) {
    const removable = v.conflicts.findIndex((c) => c.resolution && c.followUp !== null);
    if (removable >= 0) v.conflicts.splice(removable, 1);
  }
}

/** Module-declared wars become backed conflicts in visual novel games. */
export function convertDeclaredWar(s: WorldState, attacker: string, target: string): void {
  const v = s.visualNovel;
  if (!v) return;
  const area = v.countryAreas[target] ?? "other";
  v.areas[area] ??= {};
  if (!hasPowerBase(s, attacker, area)) {
    changeBase(s, area, attacker, Math.max(0, REAL_POWER_BASE - (v.areas[area]![attacker]?.value ?? 0)), "Intervention declared by " + nm(s, attacker));
  }
  startConflict(s, target, "crisis", nm(s, attacker) + " intervened in " + nm(s, target) + ", turning an internal dispute into an open war.");
}
