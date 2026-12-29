import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SimulationEngine } from "../src/engine/engine";
import { decodeHistory } from "../src/engine/historyCodec";
import {
  MAX_CONFLICT_DAYS, MIN_CONFLICT_DAYS, eligibleBackers, familyOf, hasPowerBase, startConflict,
} from "../src/engine/visualNovel";
import type { BackedConflict, Family, ResolutionType } from "../src/engine/visualNovelTypes";
import { world2025Modules, world2025Scenario } from "../src/data/world2025";
import { buildRunSave, parseRunSave } from "../src/setup/saveFile";

function novel(seed: number, playerTag: string | null = null) {
  return new SimulationEngine({ scenario: world2025Scenario, modules: world2025Modules, seed, playerTag, visualNovel: true });
}

function runSave(e: SimulationEngine) {
  return JSON.parse(JSON.stringify(buildRunSave(world2025Scenario, world2025Modules, e.exportSave())));
}

function load(save: ReturnType<typeof runSave>) {
  const parsed = parseRunSave(JSON.stringify(save));
  if (!parsed.ok) throw new Error(parsed.error);
  const e = new SimulationEngine({ scenario: parsed.save.scenario, modules: parsed.save.modules, seed: parsed.save.state.seed, playerTag: parsed.save.state.playerTag });
  e.loadSave({ kind: "alt-history-save", version: 1, state: parsed.save.state, history: parsed.save.history });
  return e;
}

const canon = (x: unknown): unknown => Array.isArray(x) ? x.map(canon)
  : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon((x as Record<string, unknown>)[k])])) : x;

/** Step day by day and report each conflict at the moment it resolves. */
function watchResolutions(e: SimulationEngine, days: number, visit: (c: BackedConflict, e: SimulationEngine) => void) {
  const done = new Set<string>();
  for (let d = 0; d < days; d++) {
    e.step(1);
    for (const c of e.state.visualNovel?.conflicts ?? []) {
      if (c.resolution && !done.has(c.id)) {
        done.add(c.id);
        visit(c, e);
      }
    }
  }
}

describe("visual novel simulation", () => {
  it("is deterministic for the same seed", () => {
    const a = novel(11);
    const b = novel(11);
    a.step(365 * 6);
    b.step(365 * 6);
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.state.visualNovel!.conflicts.length).toBeGreaterThan(3);
    const c = novel(12);
    c.step(365 * 6);
    expect(c.snapshot()).not.toEqual(a.snapshot());
  });

  it("lets only countries with a real regional power base back a war", () => {
    const e = novel(4);
    e.step(200);
    const v = e.state.visualNovel!;
    const eligible = eligibleBackers(e.state, "MOZ");
    expect(eligible.length).toBeGreaterThan(0);
    for (const tag of eligible) expect(hasPowerBase(e.state, tag, "southern_africa")).toBe(true);
    // A distant country without a base in the area cannot join.
    const outsider = Object.keys(e.state.countries).find((t) => t !== "MOZ" && !((v.areas.southern_africa?.[t]?.value ?? 0) > 0));
    expect(outsider).toBeDefined();
    expect(eligible).not.toContain(outsider);
    // A weak foreign foothold is not a real power base, while a regional neighbor keeps its stake.
    v.areas.southern_africa![outsider!] = { value: 2, reason: "Small mission", rooted: 0 };
    if (v.countryAreas[outsider!] !== "southern_africa") expect(eligibleBackers(e.state, "MOZ")).not.toContain(outsider);
    v.areas.southern_africa![outsider!]!.value = 3;
    expect(eligibleBackers(e.state, "MOZ")).toContain(outsider);

    const conflict = startConflict(e.state, "GNB", "crisis")!;
    expect(conflict.eligible).toEqual(eligibleBackers(e.state, "GNB"));
    for (const b of conflict.backers) expect(conflict.eligible).toContain(b.tag);
  });

  it("keeps the number of backers meaningful over eleven years", () => {
    for (const seed of [1, 2, 3]) {
      const e = novel(seed);
      e.step(365 * 11);
      const counts = e.state.visualNovel!.conflicts.map((c) => c.backers.length).sort((a, b) => a - b);
      expect(counts.length).toBeGreaterThan(5);
      expect(counts[counts.length - 1]).toBeLessThanOrEqual(10);
      expect(counts[Math.floor(counts.length / 2)]).toBeLessThanOrEqual(7);
    }
  });

  it("draws a winner from the listed entrants and aligns a backed winner with its backer", () => {
    let backed = 0;
    for (const seed of [1, 2, 3, 7]) {
      const e = novel(seed);
      watchResolutions(e, 365 * 8, (c, eng) => {
        const r = c.resolution!;
        if (!r.draw) return;
        const winner = r.draw.entrants.find((x) => x.id === r.draw!.winnerId);
        expect(winner).toBeDefined();
        expect(r.draw.roll).toBeGreaterThanOrEqual(1);
        expect(r.draw.roll).toBeLessThanOrEqual(r.draw.total);
        expect(r.draw.entrants.reduce((n, x) => n + x.weight, 0)).toBe(r.draw.total);
        expect(winner!.factionId).toBe(r.winnerFaction);
        expect(winner!.backer).toBe(r.backer);
        for (const x of r.draw.entrants) if (x.backer) expect(c.eligible).toContain(x.backer);
        if (r.backer) {
          backed += 1;
          const country = eng.state.countries[c.tag]!;
          const patron = eng.state.countries[r.backer]!;
          expect(country.opinions[r.backer] ?? 0).toBeGreaterThan(0);
          if (["annexation", "puppet", "revolution", "concessions", "protectorate"].includes(r.type)) {
            expect(country.ideology).toBe(patron.ideology);
          }
          const dep = eng.state.visualNovel!.dependencies[c.tag];
          if (dep) expect(dep.overlord).toBe(r.backer);
        }
      });
    }
    expect(backed).toBeGreaterThan(10);
  });

  it("resolves wars according to the backer's character", () => {
    const byFamily = new Map<Family, ResolutionType[]>();
    for (const seed of [1, 2, 3, 5, 7, 9, 42]) {
      const e = novel(seed);
      watchResolutions(e, 365 * 9, (c, eng) => {
        const r = c.resolution!;
        if (!r.draw) return;
        if (!r.backer) {
          expect(r.type).toBe("local");
          return;
        }
        const fam = familyOf(eng.state.countries[r.backer]!.ideology);
        byFamily.set(fam, [...(byFamily.get(fam) ?? []), r.type]);
      });
    }
    const share = (fam: Family, types: ResolutionType[]) => {
      const all = byFamily.get(fam) ?? [];
      return all.length ? all.filter((t) => types.includes(t)).length / all.length : NaN;
    };
    expect((byFamily.get("democratic") ?? []).length).toBeGreaterThan(5);
    expect(share("democratic", ["elections"])).toBeGreaterThan(0.7);
    expect(share("democratic", ["annexation", "puppet"])).toBe(0);
    const imperial = [...(byFamily.get("imperialist") ?? []), ...(byFamily.get("nationalist") ?? [])];
    expect(imperial.length).toBeGreaterThan(2);
    expect(imperial.filter((t) => t === "annexation" || t === "puppet").length / imperial.length).toBeGreaterThan(0.5);
    if ((byFamily.get("revolutionary") ?? []).length) expect(share("revolutionary", ["revolution", "puppet"])).toBe(1);
  });

  it("ends every conflict between six months and two years", () => {
    for (const seed of [1, 3, 42]) {
      const e = novel(seed);
      e.step(365 * 11);
      const resolved = e.state.visualNovel!.conflicts.filter((c) => c.resolution);
      expect(resolved.length).toBeGreaterThan(5);
      for (const c of resolved) {
        const days = c.resolution!.endDay - c.startDay;
        expect(days).toBeGreaterThanOrEqual(MIN_CONFLICT_DAYS);
        expect(days).toBeLessThanOrEqual(MAX_CONFLICT_DAYS);
      }
      for (const c of e.state.visualNovel!.conflicts.filter((x) => !x.resolution)) {
        expect(e.state.tick - c.startDay).toBeLessThanOrEqual(MAX_CONFLICT_DAYS);
      }
    }
  });

  it("names blocs for the politics their members share", () => {
    for (const seed of [1, 2, 3, 7, 42]) {
      const e = novel(seed);
      e.step(365 * 11);
      const s = e.state;
      const v = s.visualNovel!;
      for (const f of Object.values(s.factions)) {
        if (!f.memberTags.length) continue;
        // Older versions named a second bloc "<Bloc> of <Country>". Authored names such as "Charter of Technates" are fine.
        for (const c of Object.values(s.countries)) expect(f.name.endsWith(" of " + c.name), f.name).toBe(false);
        const fam = v.blocs[f.id]?.family;
        for (const m of f.memberTags) {
          if (familyOf(s.countries[m]!.ideology) === fam) continue;
          // Only a dependent country may sit in a bloc of another character.
          expect(v.dependencies[m], m + " in " + f.name).toBeDefined();
        }
      }
    }
  });

  it("round trips a long campaign through a compact delta save", () => {
    const e = novel(3);
    e.step(365 * 11);
    const save = runSave(e);
    const text = JSON.stringify(save);
    expect(save.history.some((h: { delta?: unknown }) => h.delta !== undefined)).toBe(true);
    expect(text.length).toBeLessThan(JSON.stringify(e.history).length / 4);
    const decoded = decodeHistory(save.history);
    expect(decoded.length).toBe(e.history.length);
    decoded.forEach((snap, i) => expect(canon(snap)).toEqual(canon(e.history[i])));

    const r = load(save);
    expect(r.snapshot()).toEqual(e.snapshot());
    r.step(365);
    e.step(365);
    expect(r.snapshot()).toEqual(e.snapshot());
  });

  it("replays and branches from a loaded delta save", () => {
    const e = novel(8);
    e.step(365 * 5);
    const r = load(runSave(e));
    const index = Math.floor(r.history.length / 2);
    r.restoreCheckpoint(index);
    e.restoreCheckpoint(index);
    expect(r.snapshot()).toEqual(e.snapshot());
    r.truncateHistoryAfter(r.state.tick);
    expect(r.history.every((h) => h.tick <= r.state.tick)).toBe(true);
    r.step(200);
    e.step(200);
    expect(r.snapshot()).toEqual(e.snapshot());
  });

  it("keeps player choices working and deterministic", () => {
    const a = novel(21, "PRT");
    const b = novel(21, "PRT");
    for (const e of [a, b]) {
      for (let d = 0; d < 365 * 4; d++) {
        const p = e.state.pending[0];
        if (p?.kind === "focus") e.chooseFocus(p.options[0]!);
        else if (p?.kind === "event") e.chooseEventOption(p.eventId, p.options[0]!.id);
        else e.step(1);
      }
    }
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.state.visualNovel!.storyCount).toBeGreaterThan(3);
  });
});

describe("older saves", () => {
  for (const name of ["visual-novel-9f64389-save.json", "visual-novel-optin-9f64389-save.json"]) {
    it("loads the earlier visual novel save " + name + " and keeps it deterministic", () => {
      const fixture = JSON.parse(readFileSync(new URL("./fixtures/" + name, import.meta.url), "utf8"));
      const a = load(fixture.save);
      const b = load(fixture.save);
      expect(a.state.visualNovel).toBeDefined();
      expect(a.history.length).toBe(fixture.save.history.length);
      a.restoreCheckpoint(0);
      expect(a.state.tick).toBe(fixture.save.history[0].tick);
      // Snapshots are taken weekly, so the last one can be a few days behind the saved state.
      // Rewind both copies to it before continuing, so both start from the same day.
      a.restoreCheckpoint(a.history.length - 1);
      b.restoreCheckpoint(b.history.length - 1);
      expect(a.state.tick).toBe(b.state.tick);
      a.step(365);
      b.step(365);
      expect(a.snapshot()).toEqual(b.snapshot());
      const again = load(runSave(a));
      again.step(100);
      a.step(100);
      expect(again.snapshot()).toEqual(a.snapshot());
    });
  }

  it("loads the story-mode save from b0de82c without visual novel state", () => {
    const parsed = parseRunSave(readFileSync(new URL("./fixtures/b0de82c-save.json", import.meta.url), "utf8"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const e = load(parsed.save as never);
    expect(e.state.visualNovel).toBeUndefined();
    e.step(365);
    expect(e.state.visualNovel).toBeUndefined();
    e.enableVisualNovel();
    e.step(365);
    expect(e.state.visualNovel).toBeDefined();
  });
});
