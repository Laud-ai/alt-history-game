# HOI4 visual novel spec

Status: planned first slice, on the local `visual-novel` branch. The game is a HOI4-style visual novel: the map fills the screen, and the player lives through decisions and text while rival ideals compete across the world. All narrative text in this slice is original. No HOI4 mod files were available for this work.

## Research

**How the story reaches the player.** The New Order (TNO) keeps much of its plot in national focuses and decisions, tells it through a very large number of long events and flavour descriptions, and largely removes manual peace conferences and standard diplomacy ([Wargamer](https://www.wargamer.com/hearts-of-iron-4/mod-the-new-order)). HOI4 itself separates country events from news events; a major news event can be shown to every country ([Event modding](https://hoi4.paradoxwikis.com/Event_modding)). TNO reserves super events, usually with music, for major conflicts and political changes ([TNO Super Events](https://tno.wiki/wiki/Super_Events)). The Fire Rises (TFR) uses similar super events for civil wars ([TFR Superevents](https://thefireriseswiki.miraheze.org/wiki/Superevents)).

**Frequency.** HOI4 has no universal event frequency. Events are triggered by focuses and decisions or use a mean time to happen, checked periodically ([Event modding](https://hoi4.paradoxwikis.com/Event_modding)). Most national focuses take 70 days ([User interface](https://hoi4.paradoxwikis.com/UI)). TNO is described as reading-heavy, but a measured number of events per month was not found. The pacing below is therefore a design choice.

**Proxy wars.** In TNO, the great powers mostly compete through spheres of influence and proxy wars, often civil wars. A backing player can send volunteers or use foreign policy decisions. Victories change a sphere's standing, and wars and political changes raise world tension ([TNO Cold War](https://tno.wiki/wiki/Cold_War)). In its South African War, starting November 1963 and listed as lasting into the mid-1960s, the United States backs South Africa and Germany backs the opposing coalition; outcomes range from total victory for either side to ceasefires ([South African War](https://tno.wiki/wiki/South_African_War)).

**Civil and regional wars.** Kaiserreich's American crisis depends on earlier political choices, can produce different sets of factions, and gives the reunified winner a new foreign policy, including obligations to whoever helped ([Kaiserreich United States](https://kaiserreich.wiki/United_States/Paths)). Kaiserreich handles puppeting and government changes automatically through scripted events ([Kaiserreich FAQ](https://kaiserreich.wiki/Frequently_Asked_Questions)). Kaiserredux expands Kaiserreich with more scenarios and is less concerned with strict realism ([TV Tropes](https://tvtropes.org/pmwiki/pmwiki.php/VideoGame/Kaiserredux)). TFR lists wars with dates, causes, supporters and several possible outcomes; one war's result can cause another, and some outcomes differ by the winner's ideology ([TFR List of Wars](https://thefireriseswiki.miraheze.org/wiki/List_of_Wars)). The documented examples run from about a year to several years. An average war length across these mods was not verified.

**Peace and alliances.** In base HOI4, the AI tends by ideology: fascist and non-aligned countries annex, democracies liberate or change governments, and communists install puppets ([Peace conferences](https://hoi4.paradoxwikis.com/Peace_conferences)). Kaiserreich starts with several ideological blocs, such as the Entente of exiled powers opposed to Germany ([Entente](https://kaiserreich.wiki/Entente)). Forming or joining a HOI4 faction raises world tension ([World tension](https://hoi4.paradoxwikis.com/World_tension)). TNO spheres gain and lose members as the cold war develops. The exact frequency of alliance changes in each mod was not verified.

**Layout.** HOI4 is played on the world map. National panels open from the flag and menu buttons along the upper left, alerts appear at the top, and a summary bar runs across the top ([User interface](https://hoi4.paradoxwikis.com/UI)). Space pauses and resumes ([Hotkeys](https://hoi4.paradoxwikis.com/index.php?title=Hotkeys&oldid=60693&veaction=edit&mobileaction=toggle_view_mobile)). Placing date and speed controls in the top-right corner follows the designer's recollection of HOI4; the pages read for this spec did not explicitly confirm that corner.

**Reuse.** Kaiserreich permits reuse with attribution and other restrictions, including non-commercial use and a prohibition on AI training, fine-tuning and evaluation ([Usage Policy](https://kaiserreich.wiki/Usage_Policy)). That restriction matters to this project's plan to use AI offline to adapt mods; check it before importing Kaiserreich content. No reuse terms specific to TNO, Kaiserredux or TFR were verified. This public repository ships only original text.

## The experience to reproduce

In the original by-hand world experiment, each country chose a path in light of everything already decided. A collapse produced several factions with foreign backers. The winner reunified the country and received a new tree shaped by the war and its supporters. Civil and proxy wars come first while world tension rises, followed by a final contest between major blocs. Foreign backers enter a weighted draw, and the winning backer's will shapes the country.

Current main has a dashboard layout, finishes each country's focuses within 26 to 49 days, and schedules generic wars between whole countries.

## First playable slice

### Screen

- The map is the whole screen. An opening screen lets the player choose a country, watch as an observer, or load a saved game.
- Small edge tabs open one drawer over the map: Country, Decisions, Focuses, Diplomacy, Wars, Chronicle, and Setup. Clicking a country on the map opens its Country drawer.
- Date, play/pause, speed and step controls sit in the top-right corner.
- On a phone, tabs form a scrollable bottom strip and the drawer uses most of the screen width.
- Keep saves, timeline replay, module manager, imports and observer mode.

### Time

- In new games, module focuses take about twelve times as long, so a 7-day focus becomes about 84 days and a country's tree lasts roughly one to two years.
- Module event rates and decision cooldowns slow down as well. AI countries take module decisions far less often.
- After the initial tree, and after every civil war, each country continues through longer narrative chapters, so no country is left without a story. A victorious faction receives new focus content.
- The campaign spans 2025 to 2036, the period of the Great Fracture setting.

### Backed conflicts

- New games replace generic scheduled wars with backed conflicts.
- Add lightweight conflict countries for Mozambique, Guinea-Bissau, and several other African and non-African areas. They appear on the map and can themselves develop a power base.
- A collapse focus starts a civil war. Regional crises also start irregularly, without fixed identical timing.
- Three local factions emerge, representing different ideals.
- Every country with a power base in that area can join. Initial power bases come from history (former colonial ties, language, trade) and geography. Winning a conflict increases the backer's power base in that area and can spread it to neighboring countries.
- AI countries usually back the faction closest to their own ideology. The eligible player chooses a faction or stays out. Unbacked local factions also enter the draw, so a local movement can win on its own.
- The war lasts at least six months and always ends by two years. The final weighted draw is seeded, lists every entrant with its weight and reasons, and records the result.
- The player can spend simple decisions during a war: reinforce a faction, mediate, or seek peace.
- The winner reunifies the country. If backed, it aligns closer to the leading backer.
  - Imperialist backers usually annex or install a puppet.
  - Democratic backers usually allow local elections.
  - Revolutionary backers spread their ideology.
  - Extractive backers take economic concessions and place a puppet or dependent government.
  - Authoritarian and neutral backers have their own tendencies.
- About six months later, every resolved conflict gets a follow-up. The player may choose how their own country, or a country they backed, handles that follow-up.

### Blocs, tension and the end

- Countries review membership every few months. Shared ideology, support in past wars, dependence and a common threat can bring countries together. A change of ideology or poor relations can make a country leave or defect.
- World tension rises with time, outbreaks, conquests and bloc formation, and dips slightly after peaceful settlements.
- Final contest: once the world has passed at least several years and tension is critical, stop new local conflicts, let active ones finish, then hold a final contest between the two largest rival blocs. Resolve it by a visible weighted draw within a year. The winning bloc reshapes the losing leader according to its ideology, and every player gets an epilogue.

### Narrative

- Store text as data templates with placeholders, a kind, title, body and options, so imported mod content can later be converted into the same format.
- Player receives domestic chapters based on their path, interactive events between their path and another country's path, conflict choices and follow-ups.
- Major foreign events appear as a small non-blocking news card that can be dismissed or skipped, and remain readable in Chronicle. Only decisions that concern the player pause the game. Single available focuses do not require a popup.

### Saves and determinism

- Use an optional `visualNovel` object on world state with its own serialized random stream. Keep all state plain JSON for a possible future world export; do not build that export now.
- Old saves without this object continue with their previous behavior. An older save can opt in; existing wars are settled first through a mediated peace.
- No live AI calls.

## Remaining after the first slice

Update this section when the first slice is complete.
