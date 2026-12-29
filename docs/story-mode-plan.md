# Story mode plan

Audited at `main` 4b87a3d. All proposed story content is original, based on Tiago's Great Fracture notes. No HOI4 mod files were found; repository fixtures are parser samples only.

## What Tiago asked for

On Dec 27, 2026 he wrote: "pick a country and play out a story in a world where every country follows a randomized path", and "more than anything I enjoy setting up a messy mat of competing ideals and having them fight it out." In his Kaiserredux game, "I was an empire, Mongolia was an Empire, so we bot supported China's crumbling Empirial faction into power. Then the game happened and I got stuck for years trapped in a stalemate". He said players without game knowledge get "no satisfying outcome", and wants modules that can be exchanged or stacked, run by code with AI only adapting content. No later feedback from him about playing the live build was found in the searched logs.

## What the build does

Method: 30 observer seeds on world-2025, 1,825 daily ticks each (Jan 2025 to Jan 2030), plus 360 player runs (30 seeds for each of 12 countries) choosing randomly among offered options.

- **Wars:** 0 started, 0 ended, so no average length. The 12 country modules contain no war effects. `declareWar` only adds a pair and a chronicle line; `makePeace` only removes it. There is no winner, progress, or consequence. An injected USA-China war remained open after five years in 30/30 runs. The separate demo scenario also left 30/30 wars unresolved.
- **Content:** each country completes its last focus on day 26 to 49 (median 31), after 4 to 8 focuses. Last event per country: median day 92, latest day 671. All 54 events fire once. After year 1, only 8 events occurred across all 30 runs. AI decisions keep repeating; 1,960 faction chronicle entries after year 1 include repeated joins to the same faction.
- **Choices:** 8.36 player prompts per five-year run on average (6 to 15), nearly all in year 1: 4.59 focus prompts (3.48 with only one option) and 3.74 events. Years 3 to 5: zero.
- **Other countries:** a player received 0.81 direct changes or foreign-triggered events per run (0 to 4); 163/360 player runs had none. Optional foreign-triggered decisions add more. Some causes are wrong: in 3 observer seeds the USA saw "Berlin Looks West" after the USA itself had formed Atlantic Green. Opinions are stored but drive no engine behavior.
- **Reach:** all 186 focuses (180 starter plus 6 bonus) and all 54 events occurred somewhere across the observer seeds. 0 structurally blocked country-runs out of 360, 0 missing prerequisites, 0 cycles. Each of the 12 countries has 4 terminal paths, but endings have no closing story.

UI: the game opens as an observer with no introduction. It shows ticks, raw ideology ids such as `liberal_democracy`, flags, and country codes. Choices are summarized with internal terms such as "Set flag", and in the screenshot the side focus tree hid its opening node. The map has no country labels.

## Ranked gaps

1. **Wars never happen or resolve**, so competing ideals mostly settle into color changes on the map.
2. **The personal story ends after about a month** of focuses, with no epilogue.
3. **Few consequences cross borders**, and those that do rarely name the real cause.
4. **Ideals do not contest power inside a country.** One early branch choice fixes the whole path.
5. **Newcomer UI** assumes HOI4 vocabulary.
6. Later: adapter for real mods and automatic cross-era chaining. `chainNext` is validated but not executed by the engine.

## First slice and design

The first build adds bounded wars and the conflicts that start them, because resolving wars alone would change nothing in world-2025.

- **Data:** optional `WorldState.storyWar` metadata stores each war's start tick, deadline, cause, and resolved outcomes, with cause text and winner. Keep existing `WarState` pairs for compatibility. Update `cloneSnapshotState` so history preserves the new data.
- **Engine:** every 90 days, up to a small cap of simultaneous wars, countries with different ideologies can start a crisis that becomes a war, preferring different factions and negative opinions. Use readable country names and real causes. After at least 60 days, monthly seeded checks can end a war; at 365 days it always ends. Outcomes: attacker victory, defender victory, or negotiated settlement. Both sides are eligible to win in every war. Victory changes the loser's ruling ideology toward the winner's or installs a negotiated government, and records the result. Existing `makePeace` closes metadata too. Do not annex whole countries, because each country is one map region.
- **UI:** story choice cards for later player interaction are deferred. This slice writes plain-language war starts and outcomes into the major chronicle, shows war details and deadlines in the country panel, and pauses for wars involving the player.
- **Determinism:** use a separate serialized seeded stream so legacy behavior and previews are unaffected. Iterate countries in sorted order. No live AI calls.
- **Compatibility:** new games enable the feature. Saves without the new field, including localStorage key `alt-history-quick-save`, remain valid and continue exactly as saved (classic mode); offer turning the feature on explicitly if needed. Existing modules and JSON or Clausewitz imports need no changes because the system derives conflicts from runtime ideology and factions. Swapped and stacked modules continue to work. Authoring can later add optional module-specific war text.
- **Acceptance:** across 30 seeds and five years, at least one war occurs in every world-2025 run; 100% of wars older than 365 days have a recorded outcome; both attacker and defender victories occur; same seed and same choices give identical state; legacy saves match their previous continuation; imported modules still load; all tests and build pass; headless play has 0 console or page errors.

Further story mode, deferred: three rival internal movements per country, one domestic or foreign choice every 60 to 90 days with plain-language consequences, reactions carrying the actual source country, and an epilogue after five years.
