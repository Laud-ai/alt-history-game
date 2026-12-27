# Design notes from Tiago's logs

Searched on Sun Dec 27, 2026 (Europe/Lisbon) with grok-search, ai-search, and bot-search for: Great Fracture, USA 2025, Alternate Foci, HOI4, Kaiserredux, Fire Rises, focus tree, narrative sandbox. Related hits also covered Kaiserreich, TNO, and alternate history.

## Sources

- ChatGPT, "USA 2025 Alternate Foci" (started 2025-07-11, continued into 2026-04-09). Tiago's modern-day alternate focus roleplay.
- Gemini, Great Fracture simulation (2026-04-09 to 2026-04-11). Continuation of that world.
- Grok, "The Great Fracture: Five Ideological Blocs" (2026-06-27).
- Grok, "Political Sim Game Design Ideas" (2026-06-04).
- Grok, "Modern HOI4 Ideology Framework" (2026-06-25).
- Grok, "Hybrid Civ Focus Trees" (2026-07-28).
- Grok, "HOI4 Western Federation Formable Mods" (2026-07-28).

Bot chats only mention Great Fracture and "USA 2025 alternate foci" as archive labels. No separate UI spec turned up there.

## What Tiago asked for

From the opening of "USA 2025 Alternate Foci": Kaiserredux is the quintessential alternate-history mod experience, because every country has focuses ranging from plausible to wildly unlikely, based on historical figures. The Fire Rises does something similar on a lesser scale in the modern world. He wanted alternate focuses for modern nations, based on current living rulers, both probable and wild, starting in 2025. He called these "alternative focuses."

He then requested focus lists for the USA, China, Russia, Germany, India, Japan, the United Kingdom, France, Italy, Canada, Brazil, and Portugal, and later many more countries.

Play pattern across ChatGPT, Gemini, and Grok:

- Ask for a country's alternate paths.
- Later he standardizes this as 7 paths, and says the set must include a business-as-usual route (current system kept), a collapse route, and a wildcard route. He also asked Jamaica for plausible alternatives, collapse options, and wildcard or secret routes, "in the style of mods like Kaiserredux, Red Flood, The Fire Rises."
- Pick one path, then ask for a timeline from the normal 2025 start and a focus tree, often focused on geopolitical goals, alliances, and enemies.
- Ask how that path reacts to other countries' chosen paths and to foreign backers.

UI preference he stated directly (Grok, Great Fracture, Bosnia): add representative emojis so the vibe of each faction is clearer in the path title and focus tree points, and repost with emojis, colors, and symbols, without rewriting.

## Great Fracture lore he locked in

System prompts he supplied describe a persistent world-state, 2025 to 2036, modeled on Kaiserredux, TNO, and The Fire Rises. Requested outputs: focus trees split into Political, Economic, Military, and Foreign Policy; national spirits; event timelines; geopolitical analysis. Tone: serious, narrative-heavy, event-driven. Nations identified by TAG_Ideology, for example RUS_LIBDEM and FRA_NATPOP.

Five blocs in the Grok prompt:

1. Atlantic Green Bloc (Green Technocracy): Germany (GER_ECOSOC, Robert Habeck) and the USA (USA_REFORMIST_LEFT, Ayanna Pressley). Climate policy and a degrowth mandate.
2. Revivalist Axis / European Meat Axis (National Populism): France (FRA_NATPOP, Marine Le Pen) and Poland (POL_CRUSADE, Zbigniew Ziobro).
3. Red International (Neo-Maoism): China (CHI_ULTRANAT, Xi Jinping), plus Horn of Africa partners and North Sea Syndicates.
4. Kleptocratic Axis: Mexico (MEX_CARTEL) and Italy (ITA_MAFIA), including the Iranian Protectorate of Armenia.
5. New Burgundy Alliance (armed neutrality): Republic of Flanders, with the Netherlands and Switzerland.

Established paths named in that prompt include: USA New Reconstruction; Russia Liberal Democratic Federation under Alexei Navalny; UK collapsed, with Ireland leading a Gaelic Technocratic Federation; Germany Gaian Confederation; Japan Second Empire under Prince Arata; Turkey Kemalist Restoration under Ekrem Imamoglu; Ukraine Cossack Federation; Eritrea as Red Horn Pact hegemon after defeating Imperial Ethiopia in 2032; Brazil authoritarian populist; Canada Turtle Island Confederacy; Chile neo-Maoist Andes confederation; Morocco Neo-Almoravid Empire; Taiwan democratic independence.

Conflict zones named there: Alpine-Adriatic Void (Austria and Slovenia collapsed), Djibouti as a stateless black zone, the Chlorophyll Curtain between the Green Bloc and the Meat Axis, and Bosnia as the unresolved Balkan wildcard.

Gemini's April 2026 prompt is the same frame, with small membership differences (Ireland appears in both the Green bloc and New Burgundy). Hungary was explicitly not locked into the Meat Axis until Tiago chose a path.

## Related game-design notes

- Political Sim Game Design Ideas: a simplified modern political simulation inspired by his AI imitation of HOI4 alt-history and future mods. Nations choose a political path, then pursue conversion or conquest, or fall into civil war. Conflicts resolve by random chance, with each interested nation's interests represented. He floated later expansion into space. This is a cousin idea, not the same spec as the narrative sandbox.
- Hybrid Civ Focus Trees: he loves HOI4 mod narratives but finds those games technically complex. He wanted a focus-tree system with a modular, age-dependent structure, and asked for the minimal functional version. That supports keeping this engine free of division and economy micro.
- Modern HOI4 Ideology Framework: he asked for a realistic modern ideology system that still allows the wacky ideologies that emerge in crises. The assistant proposed a multi-layer framework. Tiago did not lock an ideology list in that chat, so ideology stays a free string in the schema.
- Western Federation chat: he remembered a modern-day HOI4 path, possibly The Fire Rises, where a NATO western-imperialist America unifies and then pushes into Europe. He asked whether that is TFR, Fire Redux, or a submod. Useful later as a wildcard USA path, not confirmed as canon.

## Implications for Phase 1

- Starter modules should follow the USA 2025 / Great Fracture vibe: modern 2025 starts, real living leaders, paths from plausible to wild, and room for business-as-usual, collapse, and wildcard routes.
- Good first set: USA, China, Germany, Russia, France, Portugal. Portugal was the country he specifically asked to finish the first batch with.
- Focus trees should be able to carry path branches, mutual exclusivity, and foreign-policy outcomes (alliances, wars, backing of other collapses).
- Path labels in his notes use emoji and color. The map UI in M2 can show those, but the schema keeps name and description as plain text plus an optional icon.
- Tags of the form TAG_IDEOLOGY are lore labels. Runtime country tags stay short HOI4-style tags such as USA, and ideology is a separate field.
- No live LLM loop. The old chats were the authoring method. The game itself ticks in code.
