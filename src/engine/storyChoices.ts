import { ideologyLabel } from "../ui/ideologies";
import type { StoryAction, StoryChoices, WarRecord, WorldState } from "./state";
import { seekStoryPeace, storyDay, warOdds } from "./wars";

interface Template {
  id: string;
  title: string;
  description: string;
  actions: StoryAction[];
  war?: WarRecord;
}

function random(c: StoryChoices): number {
  c.rngState = (c.rngState + 0x6d2b79f5) >>> 0;
  let t = c.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function enableStoryChoices(s: WorldState, reduceWars = true): void {
  if (s.storyChoices) return;
  s.storyChoices = {
    version: 1,
    rngState: (s.seed ^ 0x51ed270b ^ s.tick) >>> 0,
    nextDay: storyDay(s) === 0 ? 60 : storyDay(s) + 60,
    count: 0,
    lastTemplate: null,
    lastUsed: {},
    current: null,
  };
  if (s.storyWars && reduceWars) s.storyWars.reducedRate = true;
}

function policyAfter(war: WarRecord, tag: string, kind: "push" | "hold") {
  const old = war.policy?.tag === tag ? war.policy : { tag, advantage: 0, settlement: 0, earlyChance: 0.15 };
  if (kind === "push") {
    return {
      tag,
      advantage: Math.min(0.3, old.advantage + 0.2),
      settlement: Math.max(-0.1, old.settlement - 0.05),
      earlyChance: 0.25,
    };
  }
  return {
    tag,
    advantage: Math.max(-0.1, old.advantage - 0.05),
    settlement: Math.min(0.45, old.settlement + 0.15),
    earlyChance: 0.2,
  };
}

const pct = (n: number) => Math.round(n * 100) + "%";

function warAction(s: WorldState, war: WarRecord, tag: string, kind: "push" | "hold"): StoryAction {
  const before = warOdds(s, war, tag);
  const after = warOdds(s, { ...war, policy: policyAfter(war, tag, kind) }, tag);
  const odds = " Victory " + pct(before.win) + " to " + pct(after.win) +
    "; defeat " + pct(before.lose) + " to " + pct(after.lose) +
    "; compromise " + pct(before.settlement) + " to " + pct(after.settlement) + ".";
  return kind === "push"
    ? { id: "push", label: "Push harder", war: kind, stability: -5, politicalPower: 3,
        description: "Stability falls by 5 and political influence rises by 3. After 90 days of war, the monthly chance of ending the war is 25%." + odds }
    : { id: "hold", label: "Hold the current position", war: kind, stability: 3, tension: -2,
        description: "Stability rises by 3 and tension falls by 2. After 90 days of war, the monthly chance of ending the war is 20%." + odds };
}

export function advanceStoryChoices(s: WorldState): void {
  const sc = s.storyChoices;
  if (!sc || !s.playerTag) return;
  const day = storyDay(s);
  if (day < sc.nextDay) return;
  if (sc.current && !s.pending.some((p) => p.kind === "event" && p.eventId === sc.current!.eventId)) sc.current = null;
  if (s.pending.length > 0 || sc.current) return;

  const tag = s.playerTag;
  const c = s.countries[tag];
  if (!c) return;
  const stability = c.vars.stability ?? 0;
  const ideal = ideologyLabel(c.ideology);
  const others = Object.keys(s.countries).sort().filter((t) => t !== tag);
  const bloc = c.factionId ? s.factions[c.factionId] : undefined;
  const templates: Template[] = [];
  const war = s.storyWars?.active.find((w) => w.a === tag || w.b === tag);

  const actions = (...items: StoryAction[]) => items;
  if (war) {
    const enemyTag = war.a === tag ? war.b : war.a;
    const enemy = s.countries[enemyTag]?.name ?? enemyTag;
    const odds = warOdds(s, war, tag);
    const situation = " Current chances: victory " + pct(odds.win) + ", defeat " + pct(odds.lose) + ", compromise " + pct(odds.settlement) + ". The war will end no later than " + war.deadlineDate + ".";
    const terms: StoryAction = {
      id: "terms", label: "Seek terms", war: "terms", stability: 4,
      description: "The war ends now in a negotiated peace. Both governments remain in power, and your stability rises by 4.",
    };
    const warTexts = [
      ["war_council", "A council in wartime", "Ministers in " + c.name + " disagree over the war with " + enemy + "."],
      ["war_families", "Families ask for an end", "Families across " + c.name + " have gathered to ask what the war with " + enemy + " is costing them."],
      ["war_envoys", "Envoys at the border", "Representatives of " + enemy + " are waiting to hear how " + c.name + " intends to conduct the war."],
      ["war_winter", "The long campaign", "After " + (day - war.startDay) + " days of war, the people of " + c.name + " want a clear direction in the struggle with " + enemy + "."],
    ];
    for (const [id, title, description] of warTexts) {
      templates.push({ id: id!, title: title!, description: description! + situation, war,
        actions: actions(warAction(s, war, tag, "push"), warAction(s, war, tag, "hold"), terms) });
    }
  } else {
    templates.push({
      id: "ideals", title: "Rival voices in the capital",
      description: "Supporters of " + ideal + " and their opponents fill the squares of " + c.name + ", each demanding a say in what comes next.",
      actions: actions(
        { id: "defend", label: "Stand firmly behind the government", stability: 4, tension: 4, description: "Stability rises by 4, but public tension rises by 4." },
        { id: "listen", label: "Open talks with the opposition", stability: 2, tension: -5, politicalPower: -3, description: "Stability rises by 2 and tension falls by 5. Political influence falls by 3." },
        { id: "rally", label: "Call a national rally", politicalPower: 6, tension: 3, description: "Political influence rises by 6 and public tension rises by 3." },
      ),
    });
    templates.push({
      id: "movement", title: "What should the movement promise?",
      description: "A new generation within " + c.name + "'s governing movement wants " + ideal + " to bring changes people can see in everyday life.",
      actions: actions(
        { id: "schools", label: "Support public education", stability: 5, politicalPower: -2, description: "Stability rises by 5 and political influence falls by 2." },
        { id: "leaders", label: "Give loyal organizers more authority", politicalPower: 5, stability: -2, description: "Political influence rises by 5 and stability falls by 2." },
      ),
    });
    if (stability < 60) {
      templates.push({
        id: "unrest", title: "Unease in the towns",
        description: "With stability at " + stability + ", local councils in " + c.name + " warn that confidence in the government is slipping.",
        actions: actions(
          { id: "relief", label: "Fund emergency relief", stability: 9, politicalPower: -4, description: "Stability rises by 9 and political influence falls by 4." },
          { id: "order", label: "Tighten public order", stability: 5, tension: 6, description: "Stability rises by 5 and public tension rises by 6." },
          { id: "hear", label: "Hold public hearings", stability: 3, tension: -6, description: "Stability rises by 3 and public tension falls by 6." },
        ),
      });
    } else {
      templates.push({
        id: "confidence", title: "A moment of public confidence",
        description: "With stability at " + stability + ", " + c.name + " has room to undertake something ambitious.",
        actions: actions(
          { id: "reform", label: "Give towns more independence", stability: 3, tension: -4, description: "Stability rises by 3 and public tension falls by 4." },
          { id: "unite", label: "Strengthen the central government", politicalPower: 7, tension: 2, description: "Political influence rises by 7 and public tension rises by 2." },
        ),
      });
    }
    templates.push({
      id: "press", title: "The newspapers take sides",
      description: "Newspapers in " + c.name + " are debating whether the government under " + (c.leader || "its current leadership") + " has kept its promises.",
      actions: actions(
        { id: "answer", label: "Answer the criticism publicly", tension: -4, politicalPower: 1, description: "Public tension falls by 4 and political influence rises by 1." },
        { id: "restrict", label: "Limit criticism in the press", politicalPower: 4, tension: 5, stability: -2, description: "Political influence rises by 4, public tension rises by 5, and stability falls by 2." },
        { id: "panels", label: "Invite citizens to review government promises", stability: 4, tension: -2, politicalPower: -2, description: "Stability rises by 4 and tension falls by 2. Political influence falls by 2." },
      ),
    });

    if (bloc) {
      const allyTag = Object.keys(s.countries).sort().find((t) => t !== tag && s.countries[t]!.factionId === bloc.id);
      const ally = allyTag ? s.countries[allyTag]!.name : null;
      templates.push({
        id: "bloc", title: "A meeting of the " + bloc.name,
        description: c.name + " has been asked to support a common declaration of the " + bloc.name + (ally ? ", alongside " + ally : "") + ".",
        actions: actions(
          { id: "support", label: "Sign the common declaration", stability: 2, politicalPower: 3, ...(allyTag ? { other: allyTag, opinion: 20 } : {}),
            description: "Stability rises by 2 and political influence rises by 3." + (ally ? " Relations with " + ally + " become friendly (+40 or more)." : "") },
          { id: "amend", label: "Ask for a more limited agreement", tension: -2, politicalPower: 1, description: "Public tension falls by 2 and political influence rises by 1. Your country remains in the alliance." },
          { id: "leave", label: "Leave the alliance", leaveFaction: true, tension: 3, politicalPower: 2, description: "Your country leaves the " + bloc.name + ". Public tension rises by 3 and political influence rises by 2." },
        ),
      });
    } else {
      const foreignBloc = Object.values(s.factions).filter((f) => f.memberTags.some((t) => t !== tag))
        .sort((a, b) => a.id.localeCompare(b.id))[0];
      if (foreignBloc) {
        const leader = s.countries[foreignBloc.leaderTag]?.name ?? foreignBloc.leaderTag;
        templates.push({
          id: "invitation", title: "An invitation from abroad",
          description: leader + " leads the " + foreignBloc.name + ", and its members would welcome " + c.name + " into their alliance.",
          actions: actions(
            { id: "join", label: "Join the alliance", joinFaction: foreignBloc.id, other: foreignBloc.leaderTag, opinion: 20,
              description: "Join the " + foreignBloc.name + " and improve relations with " + leader + " by at least 20 points." },
            { id: "independent", label: "Remain independent", stability: 3, politicalPower: 2, description: "Remain outside the alliance. Stability rises by 3 and political influence rises by 2." },
          ),
        });
      }
    }

    let foreign: { tag: string; text: string; tick: number } | undefined;
    for (let i = s.chronicle.length - 1; i >= 0; i--) {
      const e = s.chronicle[i]!;
      if ((s.tick - e.tick) * (s.tickUnit === "week" ? 7 : 1) > 180) break;
      if (e.importance !== "major") continue;
      if (!["ideology", "leader", "module", "faction", "war", "peace"].includes(e.kind)) continue;
      const source = e.tag && e.tag !== tag && s.countries[e.tag] ? e.tag : null;
      if (source) {
        foreign = { tag: source, text: e.text, tick: e.tick };
        break;
      }
    }
    const otherTag = foreign?.tag ?? others[Math.floor(random(sc) * others.length)];
    if (otherTag && s.countries[otherTag]) {
      const other = s.countries[otherTag]!;
      let news = "";
      if (foreign) {
        if (foreign.text.startsWith(other.tag + " joins faction ")) news = other.name + foreign.text.slice(other.tag.length);
        else if (foreign.text.startsWith(other.tag + " leaves faction ")) news = other.name + foreign.text.slice(other.tag.length);
        else if (foreign.text.includes(" swaps to module ") || foreign.text.includes(" stacks module ")) news = other.name + " began a new political chapter";
        else news = foreign.text.replaceAll(other.tag + " ", other.name + " ");
        if (foreign.text.includes(" ideology becomes ")) news = other.name + " changed its government to " + ideologyLabel(other.ideology);
      }
      if (news && !/[.!?]$/.test(news)) news += ".";
      templates.push({
        id: "foreign", title: "News from " + other.name,
        description: (news ? "Recent world news: " + news + " " : "") +
          "People in " + c.name + " are asking how to respond to " + other.name + ", whose government follows " + ideologyLabel(other.ideology) + ".",
        actions: actions(
          { id: "cooperate", label: "Send a delegation", other: otherTag, opinion: 20, tension: -3, description: "Relations with " + other.name + " improve by at least 20 points, and tension falls by 3." },
          { id: "distance", label: "Keep a cautious distance", stability: 2, other: otherTag, opinion: -5, description: "Stability rises by 2 and relations with " + other.name + " worsen by 5 points." },
          { id: "criticize", label: "Condemn its government", other: otherTag, opinion: -25, politicalPower: 5, tension: 3, description: "Political influence rises by 5 and tension rises by 3. Relations with " + other.name + " worsen by 25 points." },
        ),
      });
      templates.push({
        id: "exchange", title: "Visitors from " + other.name,
        description: "Artists, workers, and political refugees from " + other.name + " arrive in " + c.name + ". Their reception becomes a public debate about " + ideal + ".",
        actions: actions(
          { id: "welcome", label: "Welcome the visitors", other: otherTag, opinion: 10, stability: -1, tension: -3, description: "Relations with " + other.name + " improve by at least 10 points. Stability falls by 1 and tension falls by 3." },
          { id: "festival", label: "Organize a cultural exchange", other: otherTag, opinion: 15, politicalPower: -1, description: "Relations with " + other.name + " improve by at least 15 points. Political influence falls by 1." },
          { id: "restrict", label: "Tighten entry rules", other: otherTag, opinion: -15, stability: 3, description: "Stability rises by 3." },
        ),
      });
    }
  }

  const eligible = templates.filter((t) => t.id !== sc.lastTemplate);
  const pool = eligible.length ? eligible : templates;
  if (!pool.length) return;
  // Prefer situations that have appeared least recently, with a seeded choice among them.
  const ordered = [...pool].sort((a, b) => (sc.lastUsed[a.id] ?? -1) - (sc.lastUsed[b.id] ?? -1) || a.id.localeCompare(b.id));
  const picked = ordered[Math.floor(random(sc) * Math.min(3, ordered.length))]!;

  // Normalize opinion descriptions into exact outcomes.
  for (const a of picked.actions) {
    if (a.other && a.opinion !== undefined) {
      a.opinion = (c.opinions[a.other] ?? 0) + a.opinion;
    }
  }
  for (const a of picked.actions) {
    if (!a.other || a.opinion === undefined) continue;
    const other = s.countries[a.other]?.name ?? a.other;
    const prev = c.opinions[a.other] ?? 0;
    const relation = " Relations with " + other + " change from " + prev + " to " + a.opinion + ".";
    if (a.id === "support") a.description = "Stability rises by 2 and political influence rises by 3." + relation;
    else if (a.id === "join") a.description = "Join the " + (s.factions[a.joinFaction!]?.name ?? a.joinFaction) + "." + relation;
    else if (a.id === "cooperate") a.description = "Public tension falls by 3." + relation;
    else if (a.id === "distance") a.description = "Stability rises by 2." + relation;
    else if (a.id === "criticize") a.description = "Political influence rises by 5 and public tension rises by 3." + relation;
    else if (a.id === "welcome") a.description = "Stability falls by 1 and public tension falls by 3." + relation;
    else if (a.id === "festival") a.description = "Political influence falls by 1." + relation;
    else if (a.id === "restrict") a.description = "Stability rises by 3." + relation;
  }

  sc.count++;
  const eventId = "story_choice_" + sc.count;
  sc.lastTemplate = picked.id;
  sc.lastUsed[picked.id] = sc.count;
  sc.current = {
    eventId, tag, template: picked.id, day,
    ...(picked.war ? { war: { a: picked.war.a, b: picked.war.b, startDay: picked.war.startDay } } : {}),
    actions: picked.actions,
  };
  // Vary the presentation slightly so repeated situations still read differently.
  let description = picked.description;
  const openings = [
    "",
    "In " + s.date.slice(0, 4) + ", another turning point arrives. ",
    "Letters reaching the government have brought this question to the foreground. ",
  ];
  description = openings[(sc.count - 1) % openings.length]! + description;
  s.pending.push({
    kind: "event", tag, eventId, title: picked.title, description,
    options: picked.actions.map((a) => ({ id: a.id, label: a.label, tooltip: a.description })),
  });
  sc.nextDay = day + 60 + Math.floor(random(sc) * 31);
  s.chronicle.push({ tick: s.tick, date: s.date, kind: "note", tag, text: c.name + ": " + picked.title + ".", importance: "major" });
}

export function resolveStoryChoice(
  s: WorldState,
  eventId: string,
  optionId: string,
  faction: (kind: "join" | "leave", tag: string, factionId?: string) => void,
): boolean {
  const current = s.storyChoices?.current;
  if (!current || current.eventId !== eventId) return false;
  const index = s.pending.findIndex((p) => p.kind === "event" && p.eventId === eventId);
  const action = current.actions.find((a) => a.id === optionId);
  const c = s.countries[current.tag];
  if (index < 0 || !action || !c) return false;

  if (action.stability) c.vars.stability = (c.vars.stability ?? 0) + action.stability;
  if (action.tension) c.vars.tension = (c.vars.tension ?? 0) + action.tension;
  if (action.politicalPower) c.vars.political_power = (c.vars.political_power ?? 0) + action.politicalPower;
  if (action.other && action.opinion !== undefined && s.countries[action.other]) c.opinions[action.other] = action.opinion;
  if (action.joinFaction && s.factions[action.joinFaction]) faction("join", c.tag, action.joinFaction);
  if (action.leaveFaction) faction("leave", c.tag);

  if (action.war && current.war && s.storyWars) {
    const war = s.storyWars.active.find((w) => w.a === current.war!.a && w.b === current.war!.b && w.startDay === current.war!.startDay);
    if (war) {
      if (action.war === "terms") {
        war.policy = { ...(war.policy ?? { advantage: 0, settlement: 0, earlyChance: 0.15 }), tag: c.tag };
        seekStoryPeace(s, war);
      } else {
        war.policy = policyAfter(war, c.tag, action.war);
      }
    }
  }
  const title = s.pending[index]!;
  s.chronicle.push({
    tick: s.tick, date: s.date, kind: "event", tag: c.tag,
    text: (title.kind === "event" ? title.title : "Story choice") + ": " + action.label + ". " + action.description,
    importance: "major",
  });
  s.pending.splice(index, 1);
  s.storyChoices!.current = null;
  return true;
}
