import { addDays } from "./dates";
import { ideologyLabel } from "../ui/ideologies";
import type { StoryWars, WarRecord, WorldState } from "./state";

export const MAX_WAR_DAYS = 365;

export function sameWar(a: string, b: string, c: string, d: string): boolean {
  return (a === c && b === d) || (a === d && b === c);
}

function name(s: WorldState, tag: string): string {
  return s.countries[tag]?.name ?? tag;
}

function log(s: WorldState, kind: "war" | "peace", tag: string, text: string) {
  s.chronicle.push({ tick: s.tick, date: s.date, kind, tag: s.countries[tag] ? tag : null, text, importance: "major" });
}

export function enableStoryWars(s: WorldState): void {
  if (s.storyWars) return;
  s.storyWars = {
    version: 1,
    rngState: (s.seed ^ 0x9e3779b9 ^ s.tick) >>> 0,
    active: [],
    resolved: [],
    lastEndedDay: {},
  };
  syncStoryWars(s);
}

function random(w: StoryWars): number {
  w.rngState = (w.rngState + 0x6d2b79f5) >>> 0;
  let t = w.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function storyDay(s: WorldState): number {
  return s.tick * (s.tickUnit === "week" ? 7 : 1);
}

function recordEnd(s: WorldState, war: WarRecord, winner: string | null, text: string) {
  const w = s.storyWars!;
  const day = storyDay(s);
  w.active = w.active.filter((item) => item !== war);
  w.resolved.push({ ...war, endDay: day, endDate: s.date, winner, outcome: text });
  // Keep recent outcomes only; the full chronicle retains every result.
  if (w.resolved.length > 30) w.resolved = w.resolved.slice(-30);
  w.lastEndedDay[war.a] = day;
  w.lastEndedDay[war.b] = day;
}

export function syncStoryWars(s: WorldState): void {
  const w = s.storyWars;
  if (!w) return;
  const day = storyDay(s);
  for (const war of [...w.active]) {
    if (!s.wars.some((x) => sameWar(x.a, x.b, war.a, war.b))) {
      const text = name(s, war.a) + " and " + name(s, war.b) + " agreed to peace. Both governments remain in power.";
      recordEnd(s, war, null, text);
      log(s, "peace", war.a, text);
    }
  }
  for (const pair of s.wars) {
    if (w.active.some((x) => sameWar(x.a, x.b, pair.a, pair.b))) continue;
    const a = s.countries[pair.a];
    const b = s.countries[pair.b];
    const cause = a && b && a.ideology !== b.ideology
      ? name(s, pair.a) + " (" + ideologyLabel(a.ideology) + ") went to war with " + name(s, pair.b) + " (" + ideologyLabel(b.ideology) + ") as their rival movements fought for influence."
      : name(s, pair.a) + " went to war with " + name(s, pair.b) + ".";
    w.active.push({ a: pair.a, b: pair.b, startDay: day, deadlineDay: day + MAX_WAR_DAYS, startDate: s.date, deadlineDate: addDays(s.date, MAX_WAR_DAYS), cause });
  }
}

function supporters(s: WorldState, tag: string, enemy: string): string[] {
  const c = s.countries[tag];
  if (!c?.factionId) return [];
  return Object.keys(s.countries).sort().filter((other) => {
    const o = s.countries[other]!;
    return other !== tag && other !== enemy && o.factionId === c.factionId && o.factionId !== s.countries[enemy]?.factionId;
  });
}

export function warOdds(s: WorldState, war: WarRecord, player: string): { win: number; lose: number; settlement: number } {
  const backA = supporters(s, war.a, war.b);
  const backB = supporters(s, war.b, war.a);
  const weightA = 1 + Math.min(backA.length, 3) * 0.15;
  const weightB = 1 + Math.min(backB.length, 3) * 0.15;
  const baseA = weightA / (weightA + weightB);
  let settlement = 0.2;
  let win = 0.8 * (player === war.a ? baseA : 1 - baseA);
  let lose = 1 - settlement - win;
  if (war.policy && war.policy.tag === player) {
    settlement = Math.max(0.05, Math.min(0.7, settlement + war.policy.settlement));
    win = Math.max(0.05, Math.min(1 - settlement - 0.05, win + war.policy.advantage));
    lose = 1 - settlement - win;
  }
  return { win, lose, settlement };
}

function resolve(s: WorldState, war: WarRecord, timedOut: boolean) {
  const w = s.storyWars!;
  const a = s.countries[war.a];
  const b = s.countries[war.b];
  const backA = supporters(s, war.a, war.b);
  const backB = supporters(s, war.b, war.a);
  s.wars = s.wars.filter((x) => !sameWar(x.a, x.b, war.a, war.b));
  let winner: string | null = null;
  let text: string;
  const roll = random(w);
  const policy = war.policy;
  const odds = policy ? warOdds(s, war, policy.tag) : null;
  if (!a || !b || roll < (odds ? odds.settlement : 0.2)) {
    text = name(s, war.a) + " and " + name(s, war.b) +
      (timedOut ? " accepted a mediated settlement after a year of war. " : " signed a compromise peace as crowds on both sides demanded an end to the fighting. ") +
      "Both governments remain in power and neither side gains control of the other.";
    for (const c of [a, b]) {
      if (c) c.vars.tension = (c.vars.tension ?? 0) - 5;
    }
  } else {
    const weightA = 1 + Math.min(backA.length, 3) * 0.15;
    const weightB = 1 + Math.min(backB.length, 3) * 0.15;
    let attackerWins: boolean;
    if (policy && odds) {
      const playerWins = random(w) < odds.win / (odds.win + odds.lose);
      attackerWins = playerWins ? policy.tag === war.a : policy.tag !== war.a;
    } else {
      attackerWins = random(w) < weightA / (weightA + weightB);
    }
    const win = attackerWins ? a : b;
    const lose = attackerWins ? b : a;
    const backers = attackerWins ? backA : backB;
    winner = win.tag;
    const previous = ideologyLabel(lose.ideology);
    lose.ideology = win.ideology;
    lose.leader = "Provisional Council of " + lose.name;
    if (lose.factionId && lose.factionId !== win.factionId) {
      const faction = s.factions[lose.factionId];
      if (faction) faction.memberTags = faction.memberTags.filter((t) => t !== lose.tag);
      lose.factionId = null;
    }
    lose.vars.stability = (lose.vars.stability ?? 0) - 5;
    win.vars.stability = (win.vars.stability ?? 0) + 5;
    lose.opinions[win.tag] = -40;
    text = win.name + " defeated " + lose.name + ". " +
      (backers.length ? name(s, backers[0]!) + " backed " + win.name + ". " : "") +
      (timedOut ? "A final peace conference ended the year-long war. " : "") +
      lose.name + "'s government (" + previous + ") fell, and a provisional council adopted " + ideologyLabel(win.ideology) +
      ". " + lose.name + " remains an independent country.";
  }
  recordEnd(s, war, winner, text);
  log(s, "peace", winner ?? war.a, text);
}

export function seekStoryPeace(s: WorldState, war: WarRecord): void {
  s.wars = s.wars.filter((x) => !sameWar(x.a, x.b, war.a, war.b));
  const text = name(s, war.a) + " and " + name(s, war.b) +
    " signed a negotiated peace after " + name(s, war.policy?.tag ?? war.a) +
    " offered terms. Both governments remain in power.";
  recordEnd(s, war, null, text);
  log(s, "peace", war.a, text);
}

export function advanceStoryWars(s: WorldState): void {
  const w = s.storyWars;
  if (!w) return;
  syncStoryWars(s);
  const day = storyDay(s);
  const unit = s.tickUnit === "week" ? 7 : 1;

  for (const war of [...w.active]) {
    const elapsed = day - war.startDay;
    const timedOut = day >= war.deadlineDay || day + unit > war.deadlineDay;
    if (timedOut) resolve(s, war, true);
    else if (elapsed >= 90 && Math.floor(elapsed / 30) > Math.floor((elapsed - unit) / 30) && random(w) < (war.policy?.earlyChance ?? 0.15)) {
      resolve(s, war, false);
    }
  }

  const previousDay = day - unit;
  const checkpoint = Math.floor(day / 60) > Math.floor(previousDay / 60);
  if (day < 60 || !checkpoint || w.active.length >= (w.reducedRate ? 2 : 3)) return;
  if (w.reducedRate) {
    const known = [...w.active, ...w.resolved];
    const lastStart = known.reduce((last, war) => Math.max(last, war.startDay), -Infinity);
    const since = day - lastStart;
    if (since < 180) return;
    if (since < 240 && random(w) < 0.5) return;
  } else if (w.active.length > 0 && random(w) < 0.35) return;

  const tags = Object.keys(s.countries).sort();
  const busy = new Set(s.wars.flatMap((x) => [x.a, x.b]));
  const candidates: { a: string; b: string; weight: number }[] = [];
  for (let i = 0; i < tags.length; i++) {
    for (let j = i + 1; j < tags.length; j++) {
      const x = s.countries[tags[i]!]!;
      const y = s.countries[tags[j]!]!;
      if (busy.has(x.tag) || busy.has(y.tag) || x.ideology === y.ideology) continue;
      if (x.factionId && x.factionId === y.factionId) continue;
      const cooling = [x.tag, y.tag].some((t) => w.lastEndedDay[t] !== undefined && day - w.lastEndedDay[t]! < 180);
      if (cooling) continue;
      let weight = 1;
      if ((x.opinions[y.tag] ?? 0) < 0 || (y.opinions[x.tag] ?? 0) < 0) weight += 1;
      if (s.playerTag === x.tag || s.playerTag === y.tag) weight += 1;
      candidates.push({ a: x.tag, b: y.tag, weight });
    }
  }
  if (!candidates.length) return;
  let pick = random(w) * candidates.reduce((n, c) => n + c.weight, 0);
  let chosen = candidates[candidates.length - 1]!;
  for (const c of candidates) {
    pick -= c.weight;
    if (pick < 0) { chosen = c; break; }
  }
  const pair = random(w) < 0.5 ? { a: chosen.a, b: chosen.b } : { a: chosen.b, b: chosen.a };
  s.wars.push(pair);
  syncStoryWars(s);
  const started = w.active.find((x) => sameWar(x.a, x.b, pair.a, pair.b))!;
  log(s, "war", pair.a, started.cause);
}
